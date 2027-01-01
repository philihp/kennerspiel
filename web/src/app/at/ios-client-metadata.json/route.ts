import { NextRequest, NextResponse } from 'next/server'
import { nativeClientMetadata } from '@/atproto/client'

// The PDS of a person reads this file when the person signs in with the iOS app.
// Its URL is the identifier of the app as an OAuth client.
export const GET = (request: NextRequest) =>
  NextResponse.json(nativeClientMetadata(request.nextUrl.origin), {
    headers: { 'cache-control': 'public, max-age=600', 'access-control-allow-origin': '*' },
  })
