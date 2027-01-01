// Written by scripts/pack-sound.py: where each cue starts in pack.mp3 and how
// long it lasts, in seconds, counted from the start of the original.
export const SPIKE = 0.1
export const CUES = {
  arriveFoil: [0.2500, 1.1021],
  arriveCase: [1.4721, 1.1425],
  rip: [2.8546, 2.0000],
  light: [5.2146, 4.0000],
  power: [9.5746, 4.0000],
  crack1: [13.8146, 0.6848],
  crack2: [14.6194, 0.6312],
  crack3: [15.3706, 0.6417],
  crack4: [16.1323, 0.6316],
  crack5: [16.8839, 0.6369],
  burstFoil: [17.6408, 2.3077],
  burstCase: [20.0685, 2.5543],
  spread: [22.7428, 1.0386],
  turnLeft: [23.9014, 1.7188],
  turnMid: [25.7401, 1.6164],
  turnRight: [27.4765, 1.6573],
  epic: [29.2538, 4.2063],
  legend: [33.5801, 6.5934],
  seal: [40.2935, 3.0706],
  pick: [43.4841, 0.7676],
} as const satisfies Record<string, readonly [number, number]>
