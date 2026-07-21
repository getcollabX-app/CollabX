'use client'

// Reload-on-background logic lives in the synchronous <head> script in
// layout.tsx so it fires before React hydration. Nothing to do here.
export default function BFCacheHandler() { return null }
