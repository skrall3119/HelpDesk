<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;

class AdministratorPasswordReset extends Mailable
{
    public function __construct(public string $resetUrl) {}

    public function build(): static
    {
        return $this->subject('Reset your CaseLantern administrator password')
            ->text('mail.administrator-password-reset', ['resetUrl' => $this->resetUrl]);
    }
}
