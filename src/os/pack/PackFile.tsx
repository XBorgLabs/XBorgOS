import { useEffect, useState } from 'react'
import DesktopIconShell from './Shell'
import chompCase from './case.webp'
import foil from './pack.webp'
import { setMock, useMock } from './mock'

// MOCK, not built. The pack as a file on the desktop: it fills a little every
// day you stay pledged, counts down at the end, and opens for everyone at once.
// A real card you keep sits beside it.
export default function PackFile() {
  const mock = useMock()!
  const [left, setLeft] = useState(5)
  const [note, setNote] = useState('')
  const closing = mock.day === 29
  useEffect(() => {
    setLeft(5)
    setNote('')
    if (!closing) return
    const t = window.setInterval(() => setLeft((n) => n - 1), 1000)
    return () => window.clearInterval(t)
  }, [closing, mock.day])
  useEffect(() => {
    if (closing && left <= 0) setMock({ day: 30 })
  }, [closing, left])
  const full = mock.day / 30
  const ready = mock.day >= 30
  return (
    <div className="pk-files">
      <DesktopIconShell
        at="pack"
        name="season_22.pack"
        said={note || (ready ? 'Open now, with everyone' : closing ? `Opens in 0:0${Math.max(0, left)}` : `Day ${mock.day} of 30`)}
        onOpen={() => (ready ? setMock({ open: true }) : setNote('Opens 6 January, 17:00 UTC'))}
      >
        <span className={`pk-file${ready ? ' is-ready' : ''}${closing ? ' is-closing' : ''}`}>
          <img src={foil} alt="" className="pk-file-empty" />
          <img src={foil} alt="" className="pk-file-full" style={{ clipPath: `inset(${(1 - full) * 100}% 0 0 0)` }} />
        </span>
      </DesktopIconShell>
      {mock.kept ? (
        <DesktopIconShell at="card" name="chomp_001.card" said="Your real card (sample)" onOpen={() => {}}>
          <span className="pk-kept">
            <img src={chompCase} alt="" />
          </span>
        </DesktopIconShell>
      ) : null}
    </div>
  )
}
