'use client'
import { useCallback } from 'react'
import { useRouter } from 'next/navigation'
import SevaLoader from '@/components/SevaLoader'

export default function TransitionLoadingPage() {
  const router = useRouter()

  const handleComplete = useCallback(() => {
    try {
      sessionStorage.setItem('seva_from_transition', '1')
    } catch {}
    try {
      const raw = localStorage.getItem('seva_worker')
      const parsed = raw ? JSON.parse(raw) : null
      if (parsed?.role === 'patient') {
        router.replace('/patient')
        return
      }
      if (parsed?.role === 'supervisor') {
        router.replace('/admin')
        return
      }
    } catch {}
    router.replace('/spatial')
  }, [router])

  return <SevaLoader onComplete={handleComplete} />
}
