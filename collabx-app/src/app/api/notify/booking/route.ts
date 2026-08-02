import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { deliverBookingNotification } from '@/lib/server/bookingNotifications'

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })

export async function POST(req: NextRequest) {
  const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if(!token)return NextResponse.json({ok:false},{status:401})
  const {data:authData,error:authError}=await admin.auth.getUser(token)
  if(authError||!authData.user)return NextResponse.json({ok:false},{status:401})
  const actor=authData.user.id
  const {type,bookingId,conversationId}=await req.json()

  if(type==='setup_reminder'&&conversationId){
    const {data:c}=await admin.from('conversations').select('participant_1,participant_2').eq('id',conversationId).maybeSingle()
    if(!c||![c.participant_1,c.participant_2].includes(actor))return NextResponse.json({ok:false},{status:403})
    const recipient=c.participant_1===actor?c.participant_2:c.participant_1
    await deliverBookingNotification(admin,{event:'setup_reminder',eventId:conversationId,recipientId:recipient,conversationId})
    return NextResponse.json({ok:true})
  }
  if(!bookingId)return NextResponse.json({ok:false},{status:400})

  const {data:r}=await admin.from('booking_requests').select('id,booker_id,creator_id,conversation_id,status').eq('id',bookingId).maybeSingle()
  if(r){
    if(![r.booker_id,r.creator_id].includes(actor))return NextResponse.json({ok:false},{status:403})
    const valid=(type==='created'&&r.status==='pending'&&actor===r.booker_id)||(type==='accepted'&&r.status==='accepted')||(type==='declined'&&r.status==='declined')||(type==='countered'&&r.status==='countered')
    if(!valid)return NextResponse.json({ok:false},{status:409})
    if(type!=='created'){
      const expectedType=type==='accepted'?'collab_fee':type==='declined'?'booking_declined':'booking_counter'
      const {data:m}=await admin.from('messages').select('sender_id').eq('booking_request_id',r.id).eq('message_type',expectedType).order('created_at',{ascending:false}).limit(1).maybeSingle()
      if(!m||m.sender_id!==actor)return NextResponse.json({ok:false},{status:403})
    }
    const recipient=type==='created'?r.creator_id:(actor===r.booker_id?r.creator_id:r.booker_id)
    await deliverBookingNotification(admin,{event:type,eventId:r.id,recipientId:recipient,conversationId:r.conversation_id})
    return NextResponse.json({ok:true})
  }

  const {data:b}=await admin.from('bookings').select('id,booker_id,creator_id,status').eq('id',bookingId).maybeSingle()
  if(!b||![b.booker_id,b.creator_id].includes(actor))return NextResponse.json({ok:false},{status:403})
  const allowed=(type==='fan_cancelled'&&actor===b.booker_id&&b.status==='cancelled')||(['awaiting_payment','declined','countered','cancelled'].includes(type)&&actor===b.creator_id&&b.status===type)
  if(!allowed)return NextResponse.json({ok:false},{status:409})
  const recipient=type==='fan_cancelled'?b.creator_id:b.booker_id
  await deliverBookingNotification(admin,{event:type,eventId:b.id,recipientId:recipient})
  return NextResponse.json({ok:true})
}
