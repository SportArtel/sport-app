import { useState, useEffect } from 'react'

interface Countdown {
  days: number
  hours: number
  minutes: number
  seconds: number
  expired: boolean
}

export function useCountdown(targetDate: Date): Countdown {
  const getTimeLeft = (): Countdown => {
    const diff = targetDate.getTime() - Date.now()
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true }
    const seconds = Math.floor((diff / 1000) % 60)
    const minutes = Math.floor((diff / 1000 / 60) % 60)
    const hours = Math.floor((diff / 1000 / 60 / 60) % 24)
    const days = Math.floor(diff / 1000 / 60 / 60 / 24)
    return { days, hours, minutes, seconds, expired: false }
  }

  const [timeLeft, setTimeLeft] = useState<Countdown>(getTimeLeft)

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(getTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [targetDate])

  return timeLeft
}
