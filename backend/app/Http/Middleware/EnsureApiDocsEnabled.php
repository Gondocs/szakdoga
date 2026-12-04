<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * A Swagger UI (/api/documentation) és a nyers OpenAPI leíró a teljes API-t
 * (végpontok, paraméterek, példa e-mail címek) feltérképezi egy támadó
 * számára. Fejlesztéshez hasznos, élesben viszont alapból ki van kapcsolva:
 * az API_DOCS_ENABLED env kulccsal kapcsolható, alapértéke production
 * környezetben false, egyébként true. Kikapcsolva 404-et ad (nem 403-at),
 * hogy a végpont létezését se árulja el.
 */
class EnsureApiDocsEnabled
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless((bool) config('l5-swagger.enabled'), 404);

        return $next($request);
    }
}
