import { questSound, setSoundEnabled, useSoundEnabled } from './vault/forgeSound'

// The menu bar's volume switch. The desktop only makes sound in the forge,
// the quests and the season packs; this turns them off or on, remembered. Turning it on answers
// with one tap so you hear that it worked.
export default function VolumeButton() {
  const on = useSoundEnabled()
  return (
    <button
      type="button"
      className="os-menubar-stat os-volume"
      aria-pressed={on}
      aria-label="Sound"
      title={on ? 'Sound on' : 'Sound off'}
      onClick={() => {
        setSoundEnabled(!on)
        if (!on) questSound.notch(true)
      }}
    >
      <svg width="17" height="14" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7.5h3.5L11 3.5v13l-4.5-4H3z" fill="currentColor" />
        {on ? (
          <>
            <path d="M14.5 7a4 4 0 0 1 0 6" />
            <path d="M17.5 4.5a7.5 7.5 0 0 1 0 11" />
          </>
        ) : (
          <path d="M15 7.5l5 5M20 7.5l-5 5" />
        )}
      </svg>
    </button>
  )
}
