import { Resend } from 'resend'

export async function sendEmail(to: string, subject: string, html: string) {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    await resend.emails.send({
      from: 'CollabX <notifications@collabxapp.com>',
      to, subject, html
    })
  } catch (err) {
    console.error('Email send failed:', err)
  }
}

export function emailTemplate(title: string, body: string, ctaText?: string, ctaUrl?: string) {
  return `
  <div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;padding:32px 24px;background:#F5F0E8">
    <p style="font-style:italic;font-size:20px;color:#111;margin-bottom:16px">Collab<span style="color:#9B5CF6">X</span></p>
    <h2 style="font-style:italic;font-weight:300;color:#111;font-size:18px">${title}</h2>
    <p style="font-family:sans-serif;color:#444;font-size:14px;line-height:1.5">${body}</p>
    ${ctaUrl ? `<a href="${ctaUrl}" style="display:inline-block;background:#9B5CF6;color:white;padding:12px 24px;border-radius:10px;text-decoration:none;font-family:sans-serif;font-size:14px;margin-top:16px">${ctaText}</a>` : ''}
  </div>`
}
