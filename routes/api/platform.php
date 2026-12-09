<?php

use App\Http\Controllers\PlatformTenantsController;
use Illuminate\Support\Facades\Route;

Route::get('platform/tenant-setup', [PlatformTenantsController::class, 'configuration']);
Route::get('platform/tenants', [PlatformTenantsController::class, 'index']);
Route::post('platform/tenant-access', [PlatformTenantsController::class, 'access']);
Route::post('platform/tenants', [PlatformTenantsController::class, 'store'])->middleware('throttle:platform-provisioning');

Route::get('platform/users', [PlatformTenantsController::class, 'users']);
