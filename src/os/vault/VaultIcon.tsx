// The Vault's app icon: the holder card, a person cut through it, with a
// second card fanned out behind. Traced from Sam's icon sheet. The tile behind
// it sets the colour (--vault-tile in vault.css).
const BACK =
  'M341 299.5 255 321C223 330 204 362 213 396L286 664C294 694 318 712 345 711Q354 710 360 707 363 705 361 702C352 690 348 676 348 660V305Q348 298 341 299.5Z'
const CARD =
  'M434 245H668A62 62 0 0 1 730 307V655A62 62 0 0 1 668 717H434A62 62 0 0 1 372 655V307A62 62 0 0 1 434 245Z'
const HEAD = 'M550 356A68 68 0 1 1 550 492 68 68 0 1 1 550 356Z'
const BODY = 'M448 616A8 8 0 0 1 440 607C446 552 492 510 551 510S656 552 662 607A8 8 0 0 1 654 616Z'

export default function VaultIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="210 221 520 520" aria-hidden="true">
      <path d={BACK} fill="#fff" />
      <path d={`${CARD}${HEAD}${BODY}`} fill="#fff" fillRule="evenodd" />
    </svg>
  )
}
