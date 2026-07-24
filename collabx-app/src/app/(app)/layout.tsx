'use client'

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { DiscoverPage } from './discover/page'
import { LikesPage } from './likes/page'
import { FeedPage } from './feed/page'
import { ChatPageWrapper } from './chat/page'
import { MyProfilePage } from './profile/page'

const TAB_PATHS = ['/discover', '/likes', '/feed', '/chat', '/profile'] as const
type TabPath = typeof TAB_PATHS[number]

function isTab(p: string): p is TabPath {
  return (TAB_PATHS as readonly string[]).includes(p)
}

const TAB_COMPONENTS: Record<TabPath, React.ComponentType> = {
  '/discover': DiscoverPage,
  '/likes': LikesPage,
  '/feed': FeedPage,
  '/chat': ChatPageWrapper,
  '/profile': MyProfilePage,
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const currentTab = isTab(pathname) ? pathname : null

  const [visited, setVisited] = useState<Set<TabPath>>(() =>
    currentTab ? new Set([currentTab]) : new Set<TabPath>()
  )

  useEffect(() => {
    if (currentTab) {
      setVisited(prev => prev.has(currentTab) ? prev : new Set([...prev, currentTab]))
    }
  }, [currentTab])

  return (
    <>
      {TAB_PATHS.map(path => {
        const Component = TAB_COMPONENTS[path]
        const isMounted = visited.has(path) || path === currentTab
        if (!isMounted) return null
        return (
          <div key={path} style={{ display: pathname === path ? 'block' : 'none' }}>
            <Component />
          </div>
        )
      })}
      <div style={{ display: currentTab ? 'none' : 'block' }}>
        {children}
      </div>
    </>
  )
}
