<?php

return [
    // Keep reset links out of the application's log mailer, including in development.
    'mailer' => env('PASSWORD_RESET_MAILER', 'smtp'),
];
