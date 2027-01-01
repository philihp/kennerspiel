import { NextRequest, NextResponse } from 'next/server'
import { clientMetadata } from '@/atproto/client'

// The PDS of a person reads this file when the person signs in. Its URL is the identifier of this website
// as an OAuth client, thus the file names the origin that it is served from.
export const GET = (request: NextRequest) =>
  NextResponse.json(clientMetadata(request.nextUrl.origin), {
    headers: { 'cache-control': 'public, max-age=600', 'access-control-allow-origin': '*' },
  })
