import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import BottomNav from '@/components/layout/BottomNav'

export const metadata: Metadata = {
  title: 'CollabX — Book Your Fav Creators',
  description: 'The professional booking marketplace for adult creators, fans, and studios. Private, secure, verified.',
  keywords: 'creator booking, adult creators, collabx, private shoots, creator marketplace',
  openGraph: {
    title: 'CollabX — Book Your Fav Creators',
    description: 'Connect with verified adult creators for private shoots and exclusive collaborations.',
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
