<?php

use App\Http\Controllers\PlatformTenantsController;
use Illuminate\Support\Facades\Route;

Route::get('platform/tenant-setup', [PlatformTenantsController::class, 'configuration']);
Route::post('platform/tenants', [PlatformTenantsController::class, 'store'])->middleware('throttle:platform-provisioning');
