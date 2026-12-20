<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

final class DuoAccess
{
    public function handle(Request $request, Closure $next)
    {
        if (!config('duo.enabled')) {
            return $next($request);
        }
        // The demo represents a single shop in Lubumbashi.
        config(['app.timezone'=>'Africa/Lubumbashi']);
        date_default_timezone_set('Africa/Lubumbashi');
        $route = $request->route();
        $user = $request->user();
        if ($route->named('home')) {
            return redirect()->route($user ? 'dashboard' : 'login');
        }
        if ($route->named('login', 'login.store', 'logout')) {
            return $next($request);
        }
        // Default deny, including registration, invitations, API and Fortify endpoints.
        $sales = $route->named('sales.index', 'sales.show', 'sales.pos', 'sales.store', 'sales.resolve');
        $cash = $route->named('cash.index', 'cash.show', 'cash.dashboard', 'cash.open', 'cash.close');
        $adminOnly = $route->named('articles.*', 'categories.*', 'stock.*', 'reports.*',
            'equipe.*', 'admin.dashboard', 'cash.input', 'cash.output', 'sales.cancel');
        abort_unless($sales || $cash || $adminOnly || $route->named('dashboard'), 404);
        if (!$user) {
            return redirect()->route('login');
        }
        abort_unless($user->is_active && $user->organization?->slug === 'kitunga-duo'
            && $user->organization->status === 'active' && $user->roles->count() === 1, 403);
        if ($user->isAdmin()) {
            if ($route->named('equipe.*')) abort_unless($user->isOrganizationOwner(),403);
            return $next($request);
        }
        abort_unless($user->isSeller() && !$user->isOrganizationOwner(), 403);
        if ($route->named('dashboard')) {
            return redirect()->route('sales.pos');
        }
        abort_unless($sales || $cash || $route->named('articles.index'), 403);
        return $next($request);
    }
}
