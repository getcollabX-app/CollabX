import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import BottomNav from '@/components/layout/BottomNav'

export const metadata: Metadata = {
  title: 'CollabX — Book Your Fav Creators',
  description: 'The professional booking marketplace for creators, fans, and studios. Private, secure, verified.',
  keywords: 'creator booking, collabx, creator marketplace, book creators',
  openGraph: {
    title: 'CollabX — Book Your Fav Creators',
    description: 'Connect with verified creators for private sessions and exclusive collaborations.',
    url: 'https://collabxapp.com',
    siteName: 'CollabX',
    type: 'website',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          {children}
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  )
}
