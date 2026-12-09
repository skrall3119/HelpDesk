<?php

namespace App\Http\Middleware;

use App\Mail\AdministratorPasswordReset;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class DeliverRecoveryMail
{
    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        $mail = $request->attributes->get('recovery_mail');
        $request->attributes->remove('recovery_mail');
        if (! $mail || $response->getStatusCode() >= 400 || DB::transactionLevel() !== 0) {
            return;
        }
        // Run after the generic HTTP response and TenantContext commit. Never log
        // a transport exception: its contents can include the secret message body.
        try {
            Mail::mailer(config('recovery.mailer'))->to($mail['email'])
                ->send(new AdministratorPasswordReset($mail['url']));
        } catch (Throwable) {
            Log::error('Administrator password recovery mail delivery failed.', [
                'tenant_id' => $request->attributes->get('tenant_id'),
            ]);
        }
    }
}
