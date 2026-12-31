/**
 * 16-Bit Weather Platform - Flight Lookup API Route
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Returns a current or upcoming flight plan, or an explicitly requested demo.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, withApiRoute } from '@/lib/api/with-api-route';
import { lookupFlight, type FlightLookupResult, type LookupErrorCode } from '@/lib/services/flight-lookup-service';

export interface FlightLookupResponse {
  success: boolean;
  data?: FlightLookupResult;
  error?: string;
  errorCode?: LookupErrorCode | 'RATE_LIMITED' | 'API_ERROR';
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const params = request.nextUrl.searchParams;
    const headers = { ...rateLimitHeaders, 'Cache-Control': 'private, no-store' };
    try {
      const outcome = await lookupFlight(params.get('flight') ?? '', {
        startedAt,
        forceMock: params.get('mock') === '1',
      });
      if (!outcome.ok) {
        return NextResponse.json<FlightLookupResponse>(
          { success: false, error: outcome.error.message, errorCode: outcome.error.code },
          { status: outcome.error.code === 'INVALID_FLIGHT_NUMBER' ? 400 : 404, headers },
        );
      }
      return NextResponse.json<FlightLookupResponse>(
        { success: true, data: outcome.result },
        { headers: { ...headers, 'X-Flight-Source': outcome.result.source } },
      );
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return NextResponse.json<FlightLookupResponse>(
        { success: false, error: error.message, errorCode: error.status === 429 ? 'RATE_LIMITED' : 'API_ERROR' },
        { status: error.status, headers },
      );
    }
  });
}
