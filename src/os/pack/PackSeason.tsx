import { useEffect, useRef, useState } from 'react'
import './season.css'

// Preview only, for the team: what a pack does over a season. Moving through
// the days changes the two packs on the desktop.

export const SEASON_DAYS = 30

const WHEN = (day: number) =>
  day <= 1
    ? { title: 'Locked', note: 'Pledge your XBG and a locked pack lands on your desktop.' }
    : day < SEASON_DAYS
      ? { title: 'Filling up', note: 'It fills a little every day you stay pledged. There is nothing else to do.' }
      : { title: 'Ready to open', note: 'The season ends and every pack unlocks at once. Double click yours.' }

export default function PackSeason({ day, onDay }: { day: number; onDay: (day: number) => void }) {
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const now = useRef(day)
  now.current = day
  const at = WHEN(day)

  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => {
      if (now.current >= SEASON_DAYS) setPlaying(false)
      else onDay(now.current + 1)
    }, 150)
    return () => window.clearInterval(t)
  }, [playing])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !root.current?.contains(document.activeElement)) return
      setOpen(false)
      root.current.querySelector('button')?.focus()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])

  return (
    <div className="pks" ref={root}>
      <button type="button" className="pks-i" aria-label="How season packs work" aria-expanded={open} title="How season packs work" onClick={() => setOpen(!open)}>
        i
      </button>
      {open ? (
        <div className="pks-card" role="group" aria-label="How season packs work">
          <p className="pks-day">
            Day {day} of {SEASON_DAYS}
            <span>Demo</span>
          </p>
          <div aria-live="polite">
            <h3>{at.title}</h3>
            <p className="pks-note">{at.note}</p>
          </div>
          <input
            type="range"
            min={1}
            max={SEASON_DAYS}
            value={day}
            aria-label="Day of the season"
            style={{ ['--k' as string]: `${((day - 1) / (SEASON_DAYS - 1)) * 100}%` }}
            onChange={(e) => {
              setPlaying(false)
              onDay(Number(e.target.value))
            }}
          />
          <button
            type="button"
            className="pks-play"
            onClick={() => {
              if (!playing) onDay(1)
              setPlaying(!playing)
            }}
          >
            {playing ? 'Stop' : 'Play the season'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
