import { useEffect, useState, useSyncExternalStore } from 'react'
import { useAccount } from '../fanbase/account'
import { useGuest } from '../fanbase/guest'
import { earnNow, loadEarn, subscribeEarn } from '../stake/earn'
import { plateFound } from '../vault/quests'
import { setLit, setPlated } from './lit'

// Prometheus and Chestplate holders. The earn service already says whether the
// staking wallet holds either, so there is nothing extra to read. It is looks
// only: anything worth money has to be checked on a server, never from here.
// ?prometheus=1 and ?chestplate=1 show them without one, on the dev server only.

const asked = (name: string) => import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get(name) === '1'
const DEMO = asked('prometheus')
const DEMO_PLATE = asked('chestplate')
const KEY = 'xborg-os-prometheus'
const PLATE_KEY = 'xborg-os-chestplate'

// Lit once the fire has covered the screen, or at once for someone who has
// already had their moment.
export const light = () => setLit(true)

// Watches the staking wallet. Says when the moment is due, and `done` keeps it
// to once a wallet.
export function useApexWatch(ready: boolean) {
  const { me } = useAccount()
  const guest = useGuest()
  const address = me?.wallets.find((w) => /^0x[0-9a-f]{40}$/i.test(w.address))?.address ?? guest?.address ?? null
  const earn = useSyncExternalStore(subscribeEarn, earnNow, earnNow)
  const [due, setDue] = useState(false)
  useEffect(() => {
    if (address) void loadEarn(address)
  }, [address])
  const mine = earn.data?.mine
  // null while it is not known yet: nothing changes on a slow answer.
  const holds = DEMO ? true : !address ? false : mine ? Boolean(mine.boosts.prometheus) : null
  const plate = DEMO_PLATE ? true : !address ? false : mine ? Boolean(mine.boosts.chestplate) : null
  const whose = DEMO_PLATE ? 'demo' : (address ?? '').toLowerCase()
  useEffect(() => {
    if (plate === null) return
    setPlated(plate)
    if (!plate || !ready) return
    // No screen of its own, as Prometheus has: a line in the notch, once a wallet.
    try {
      if (!DEMO_PLATE && window.localStorage.getItem(PLATE_KEY) === whose) return
      if (plateFound()) window.localStorage.setItem(PLATE_KEY, whose)
    } catch {
      // Said again next time.
    }
  }, [plate, whose, ready])
  const who = DEMO ? 'demo' : (address ?? '').toLowerCase()
  useEffect(() => {
    if (holds === null || !ready) return
    if (!holds) {
      setLit(false)
      setDue(false)
      return
    }
    let seen = false
    try {
      seen = !DEMO && window.localStorage.getItem(KEY) === who
    } catch {
      // It plays again: better than never.
    }
    if (seen) light()
    else setDue(true)
  }, [holds, who, ready])
  return {
    due,
    done: () => {
      light()
      setDue(false)
      try {
        window.localStorage.setItem(KEY, who)
      } catch {
        // As above.
      }
    },
  }
}
