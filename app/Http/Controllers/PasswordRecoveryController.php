<?php

namespace App\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class PasswordRecoveryController extends EndpointController
{
    public const REQUEST_MESSAGE = 'If an eligible administrator account exists, a password reset email will be sent.';

    public function requestLink(Request $request)
    {
        $data = $this->input($request, ['email' => ['required', 'email:rfc', 'max:254']]);
        $mailer = config('recovery.mailer');
        // Apply this check before account lookup, uniformly for all addresses.
        abort_unless(in_array(config('mail.mailers.'.$mailer.'.transport'), ['smtp', 'sendmail', 'ses', 'ses-v2', 'postmark', 'resend', 'mailgun'], true), 503, 'Recovery mail is unavailable.');
        $user = $this->administrator($request, $data['email']);
        if ($user) {
            $token = bin2hex(random_bytes(32));
            $created = now()->startOfSecond();
            $this->table($request, 'administrator_password_resets')->updateOrInsert([
                'tenant_id' => $request->attributes->get('tenant_id'), 'user_id' => $user->id,
            ], [
                'token_hash' => hash('sha256', $token), 'user_version' => $user->updated_at,
                'created_at' => $created, 'expires_at' => $created->copy()->addHour(), 'consumed_at' => null,
            ]);
            // Host has already passed exact tenant-subdomain validation. Tokens in
            // fragments do not enter HTTP request URLs, access logs or referrers.
            $request->attributes->set('recovery_mail', [
                'email' => $user->email,
                'url' => 'https://'.$request->getHost().'/#reset-password='.rawurlencode($token).'&email='.rawurlencode($user->email),
            ]);
        }

        return response()->json(['message' => self::REQUEST_MESSAGE], 202);
    }

    public function reset(Request $request)
    {
        $data = $this->input($request, [
            'email' => ['required', 'email:rfc', 'max:254'],
            'token' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/D'],
            'password' => ['bail', 'required', 'string', 'min:8', 'confirmed', function ($field, $value, $fail) {
                if (strlen($value) > 72) {
                    $fail('Password must not exceed 72 UTF-8 bytes.');
                }
            }],
            'password_confirmation' => ['required', 'string'],
        ]);
        // Lock the account before its token for both issuance and redemption.
        $user = $this->administrator($request, $data['email']);
        $row = $user ? $this->table($request, 'administrator_password_resets')
            ->where('user_id', $user->id)->where('token_hash', hash('sha256', $data['token']))
            ->whereNull('consumed_at')->where('expires_at', '>', now())->lockForUpdate()->first() : null;
        abort_unless($row && CarbonImmutable::parse($row->user_version)->equalTo(CarbonImmutable::parse($user->updated_at)), 422, 'This reset link is invalid or expired. Request a new link.');
        $this->table($request, 'users')->where('id', $user->id)->update(['password' => Hash::make($data['password'])]);
        $this->table($request, 'administrator_password_resets')->where('user_id', $user->id)->update(['consumed_at' => now()]);
        $this->table($request, 'access_tokens')->where('user_id', $user->id)->delete();

        return response()->json(['message' => 'Password reset. Sign in with your new password.']);
    }

    private function administrator(Request $request, string $email): ?object
    {
        return $this->table($request, 'users')->whereRaw('lower(email) = ?', [strtolower($email)])
            ->whereNull('platform_owner_id')
            ->where('role', 'administrator')->where('active', true)->whereNull('deleted_at')->lockForUpdate()->first();
    }
}
