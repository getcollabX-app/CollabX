import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'
import { sendEmail, emailTemplate } from '@/lib/email'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  console.log('Stripe webhook received')
  const rawBody = await req.text()
  const sig = req.headers.get('stripe-signature') ?? ''
  const secret = process.env.STRIPE_WEBHOOK_SECRET

  if (!secret) {
    console.error('Webhook error: STRIPE_WEBHOOK_SECRET not configured')
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  let event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, secret)
  } catch (err: any) {
    console.error('Stripe webhook signature error:', err.message)
    return NextResponse.json({ error: `Signature verification failed: ${err.message}` }, { status: 400 })
  }

  console.log('Stripe webhook signature verified successfully, event type:', event.type)

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true })
  }

  const session = event.data.object
  const {
    purchase_id,
    type,
    reference_id,
    quantity,
    user_id: metaUserId,
    token_amount: metaTokenAmount,
    package_id: metaPackageId,
  } = session.metadata ?? {}

  if (!type) {
    console.error('Webhook error: missing type on session', session.id)
    return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
  }

  if (type !== 'token_purchase' && type !== 'vault_subscription' && !purchase_id) {
    console.error('Webhook error: missing purchase_id on session', session.id)
    return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
  }

  // ── Token purchase: handle entirely here, return early ─────────────────────
  if (type === 'token_purchase') {
    const tokUserId = metaUserId
    const tokAmount = parseInt(metaTokenAmount ?? '0', 10)
    if (!tokUserId || tokAmount <= 0) {
      console.error('Webhook error: invalid token_purchase metadata', session.id)
      return NextResponse.json({ received: true })
    }

    const { error: tokErr } = await supabaseAdmin
      .rpc('increment_token_balance', {
        p_user_id: tokUserId,
        p_amount: tokAmount,
      } as any)
    if (tokErr) console.error('Webhook error: failed to increment token balance', tokErr)
    else console.log('Token balance incremented for:', tokUserId, '+', tokAmount)

    // Record transaction
    const { error: txErr } = await (supabaseAdmin as any)
      .from('token_transactions')
      .insert({
        from_user_id: null,
        to_user_id: tokUserId,
        amount: tokAmount,
        type: 'purchase',
        reference_type: 'token_package',
        reference_id: metaPackageId ?? null,
      })
    if (txErr) console.error('Webhook error: failed to insert token_transaction', txErr)
    else console.log('token_transaction inserted for:', tokUserId, tokAmount)

    // Record purchase
    const { error: purchaseInsertErr } = await supabaseAdmin
      .from('purchases')
      .insert({
        user_id: tokUserId,
        type: 'token_purchase',
        reference_id: metaPackageId ?? null,
        amount_cents: session.amount_total ?? 0,
        status: 'completed',
        stripe_session_id: session.id,
      } as any)
    if (purchaseInsertErr) console.error('Webhook error: failed to insert purchase', purchaseInsertErr)
    else console.log('Purchase record created for token_purchase:', tokUserId)

    // Confirmation email + in-app notification
    const { data: adminData } = await supabaseAdmin.auth.admin.getUserById(tokUserId)
    const userEmail = adminData?.user?.email
    await Promise.allSettled([
      userEmail ? sendEmail(
        userEmail,
        'Tokens added to your CollabX account',
        emailTemplate(
          'Tokens added',
          `Your ${tokAmount} tokens have been added and are ready to use.`,
          'Go to Feed',
          'https://collabxapp.com/feed',
        ),
      ) : Promise.resolve(),
      createNotification(supabaseAdmin, {
        userId: tokUserId,
        type: 'coins',
        title: 'Tokens added',
        body: `+${tokAmount} tokens added to your account`,
        referenceType: 'token_purchase',
      }),
      sendPushToUser(supabaseAdmin, tokUserId, { title: 'You earned coins', body: `+${tokAmount} tokens`, url: '/me/earnings' }).catch(() => {}),
    ])

    return NextResponse.json({ received: true })
  }

  // ── Vault subscription ──────────────────────────────────────────────────────
  if (type === 'vault_subscription') {
    const { fan_id, creator_id, amount_cents: metaAmountCents } = session.metadata ?? {}
    if (!fan_id || !creator_id) {
      console.error('Webhook error: missing fan_id/creator_id for vault_subscription', session.id)
      return NextResponse.json({ received: true })
    }

    const now = new Date()
    const expires = new Date(now)
    expires.setDate(expires.getDate() + 30)

    const { error: accessErr } = await (supabaseAdmin as any)
      .from('content_access')
      .upsert(
        {
          fan_id,
          creator_id,
          access_type: 'vault_subscription',
          started_at: now.toISOString(),
          expires_at: expires.toISOString(),
          stripe_session_id: session.id,
          amount_cents: parseInt(metaAmountCents ?? '0', 10),
        },
        { onConflict: 'fan_id,creator_id,access_type' },
      )
    if (accessErr) console.error('Webhook error: failed to upsert vault content_access', accessErr)
    else console.log('Vault access granted:', fan_id, '→', creator_id, 'until', expires.toISOString())

    // Notify fan
    const { data: creatorProfile } = await supabaseAdmin
      .from('profiles')
      .select('display_name')
      .eq('id', creator_id)
      .single()
    const creatorName = (creatorProfile as any)?.display_name ?? 'the creator'

    const { data: fanAuth } = await supabaseAdmin.auth.admin.getUserById(fan_id)
    const fanEmail = fanAuth?.user?.email
    if (fanEmail) {
      await sendEmail(
        fanEmail,
        `You now have access to ${creatorName}'s vault`,
        emailTemplate(
          'Vault unlocked',
          `You now have 30-day access to ${creatorName}'s exclusive content.`,
          'View Vault',
          `https://collabxapp.com/profile/${creator_id}`,
        ),
      )
    }

    return NextResponse.json({ received: true })
  }

  // ── Standard purchase flow (booking / boost_credits / content_access) ──────

  // Mark purchase as completed
  const { error: purchaseErr } = await supabaseAdmin
    .from('purchases')
    .update({ status: 'completed', stripe_session_id: session.id })
    .eq('id', purchase_id)
  if (purchaseErr) console.error('Webhook error: failed to update purchase', purchase_id, purchaseErr)
  else console.log('Updated purchases:', purchase_id, 'status: completed')

  // Increment fan's lifetime_spend for tier calculation
  const { data: spendRow } = await supabaseAdmin
    .from('purchases')
    .select('user_id, amount_cents')
    .eq('stripe_session_id', session.id)
    .single()

  if (spendRow?.user_id) {
    await supabaseAdmin.rpc('increment_lifetime_spend', {
      user_id: spendRow.user_id,
      amount: (spendRow.amount_cents ?? 0) / 100,
    })
  }

  if (type === 'booking') {
    // Legacy bookings table update (backward compat — no-op if reference_id is a booking_request id)
    await supabaseAdmin.from('bookings').update({ payment_status: 'paid' }).eq('id', reference_id).then(() => {})

    // booking_requests flow ───────────────────────────────────────────────────
    const { data: bkReq } = await supabaseAdmin
      .from('booking_requests')
      .select('id, booker_id, creator_id, conversation_id, amount, date')
      .eq('id', reference_id)
      .maybeSingle()

    if (bkReq) {
      // Mark confirmed
      await supabaseAdmin
        .from('booking_requests')
        .update({ status: 'confirmed', updated_at: new Date().toISOString() })
        .eq('id', bkReq.id)
      console.log('booking_request confirmed:', bkReq.id)

      // Credit creator balance (agreed amount in cents; booker paid agreed + 6% platform fee separately)
      const agreedCents = Math.round(parseFloat(bkReq.amount) * 100)
      await supabaseAdmin.rpc('increment_token_balance', {
        p_user_id: bkReq.creator_id,
        p_amount: agreedCents,
      }).then(({ error }: any) => { if (error) console.error('Webhook: increment_token_balance error', error) })

      await (supabaseAdmin as any).from('token_transactions').insert({
        from_user_id: bkReq.booker_id,
        to_user_id: bkReq.creator_id,
        amount: agreedCents,
        type: 'booking',
        reference_type: 'booking_request',
        reference_id: bkReq.id,
      }).then(({ error }: any) => { if (error) console.error('Webhook: token_transactions insert error', error) })

      // Post booking_confirmed card to conversation thread
      if (bkReq.conversation_id) {
        await (supabaseAdmin as any).from('messages').insert({
          conversation_id: bkReq.conversation_id,
          sender_id: bkReq.booker_id,
          content: JSON.stringify({ amount: bkReq.amount }),
          message_type: 'booking_confirmed',
          booking_request_id: bkReq.id,
          is_ghost: false,
        }).then(({ error }: any) => { if (error) console.error('Webhook: booking_confirmed message error', error) })
      }

      // Notify creator (paid) and booker (confirmed) — fire-and-forget
      const convUrl = bkReq.conversation_id ? `/messages?conv=${bkReq.conversation_id}` : '/bookings'
      await Promise.allSettled([
        fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'}/api/notify/booking`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'paid', creatorId: bkReq.creator_id, conversationId: bkReq.conversation_id }),
        }),
        fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'}/api/notify/booking`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'confirmed', fanId: bkReq.booker_id, conversationId: bkReq.conversation_id }),
        }),
      ])
    }
  }

  if (type === 'boost_credits') {
    const qty = parseInt(quantity ?? '0', 10)
    if (qty > 0 && reference_id) {
      const { data: listing } = await supabaseAdmin
        .from('creator_listings')
        .select('boost_credits')
        .eq('profile_id', reference_id)
        .single()

      const { error: creditsErr } = await supabaseAdmin
        .from('creator_listings')
        .update({ boost_credits: (listing?.boost_credits ?? 0) + qty })
        .eq('profile_id', reference_id)
      if (creditsErr) console.error('Webhook error: failed to update boost_credits for:', reference_id, creditsErr)
      else console.log('Updated boost_credits for:', reference_id, '+', qty)

      const { data: adminData } = await supabaseAdmin.auth.admin.getUserById(reference_id)
      const userEmail = adminData?.user?.email
      if (userEmail) {
        await sendEmail(
          userEmail,
          'Credits purchased',
          emailTemplate(
            'Purchase confirmed',
            'Your credits have been added to your account.',
            'View Balance',
            'https://collabxapp.com/profile',
          ),
        )
      }
    }
  }

  if (type === 'likes_access') {
    const { data: purchase } = await supabaseAdmin
      .from('purchases')
      .select('user_id')
      .eq('id', purchase_id)
      .single()
    if (purchase?.user_id) {
      const likesAccessUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      const { error: accessErr } = await supabaseAdmin
        .from('profiles')
        .update({ has_likes_access: true, likes_access_until: likesAccessUntil })
        .eq('id', purchase.user_id)
      if (accessErr) console.error('Webhook error: failed to set likes_access_until', accessErr)
      else console.log('likes_access_until set for:', purchase.user_id, 'until:', likesAccessUntil)
    }
  }

  if (type === 'content_access') {
    const { data: purchase } = await supabaseAdmin
      .from('purchases')
      .select('user_id')
      .eq('id', purchase_id)
      .single()

    if (purchase?.user_id && reference_id) {
      const { error: accessErr } = await supabaseAdmin
        .from('content_access')
        .upsert(
          { user_id: purchase.user_id, creator_id: reference_id, granted_at: new Date().toISOString() },
          { onConflict: 'user_id,creator_id' },
        )
      if (accessErr) console.error('Webhook error: failed to grant content_access for:', reference_id, accessErr)
      else console.log('Granted content_access:', purchase.user_id, '→', reference_id)

      const { data: adminData } = await supabaseAdmin.auth.admin.getUserById(purchase.user_id)
      const userEmail = adminData?.user?.email
      if (userEmail) {
        await sendEmail(
          userEmail,
          'Content unlocked',
          emailTemplate(
            'Content unlocked',
            'You now have access to the exclusive content.',
            'View Content',
            'https://collabxapp.com/discover',
          ),
        )
      }
    }
  }

  return NextResponse.json({ received: true })
}
