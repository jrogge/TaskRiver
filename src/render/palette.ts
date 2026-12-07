// The scene's fixed palette: soft greens and blues for land and water, warm accents for task
// objects and group flags.
export const PALETTE = {
  ink: '#1e1a24',
  grass: '#5a9b4f',
  grassLight: '#63a457',
  grassDark: '#4a8743',
  leaf: '#7bc35a',
  leafDark: '#3f8a3a',
  treeLeaf: '#2f6b3a',
  treeLight: '#4c8f45',
  wood: '#8b5a2b',
  woodLight: '#b07a3f',
  rock: '#8a8f98',
  rockDark: '#5d6270',
  sand: '#d9c58f',
  bank: '#a88a5a',
  water: '#3c7fb8',
  waterDeep: '#2f6a9e',
  waterLight: '#7fb8e0',
  foam: '#e8f4fb',
  pool: '#2a5f8c',
  cliff: '#5b5048',
  cliffDark: '#433a34',
  paper: '#f4efe2',
  paperShade: '#c9c2b0',
  duck: '#f7d038',
  beak: '#f08a24',
  glass: '#8fd1c0',
  cork: '#a87a4a',
  pink: '#f28fb0',
} as const;

/** Pennant colors for groups, indexed by Group.color (0 to GROUP_COLOR_COUNT - 1). */
export const FLAG_PALETTE = ['#e4572e', '#f3a712', '#a7c957', '#2a9d8f', '#577590', '#9b5de5', '#f15bb5', '#8d6e63'];
