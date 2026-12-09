<?php

use App\Auth\Capabilities;
use App\Http\Controllers\AuthenticationController;
use App\Http\Controllers\PasswordRecoveryController;
use App\Http\Middleware\DeliverRecoveryMail;
use App\Http\Middleware\EndpointErrors;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::post('login', [AuthenticationController::class, 'login'])->middleware('throttle:login');
Route::post('password/forgot', [PasswordRecoveryController::class, 'requestLink'])
    ->middleware([EndpointErrors::class, 'throttle:password-recovery', DeliverRecoveryMail::class]);
Route::post('password/reset', [PasswordRecoveryController::class, 'reset'])
    ->middleware([EndpointErrors::class, 'throttle:password-reset']);
Route::middleware('auth:api')->group(function (): void {
    Route::get('me', [AuthenticationController::class, 'me']);
    Route::post('logout', [AuthenticationController::class, 'logout']);
});

Route::middleware([EndpointErrors::class, 'auth:api'])->group(function (): void {
    Route::get('capabilities', function (Request $request) {
        abort_if($request->all() !== [], 422, 'No input fields are supported.');

        return response()->json(['data' => Capabilities::for($request->user('api'))]);
    });
    foreach (glob(__DIR__.'/api/*.php') as $routes) {
        require $routes;
    }
});
