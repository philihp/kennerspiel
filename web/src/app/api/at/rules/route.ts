import { NextResponse } from 'next/server'
import { CURRENT_RULES } from '@/atproto/rules'
import { headers } from '../network'

// GET /api/at/rules
//
// The version of the game engine that this website plays. A client that makes a game (the iOS app) puts this value
// in the field `rules` of the game record.

export const GET = () => NextResponse.json({ rules: CURRENT_RULES }, { headers })
