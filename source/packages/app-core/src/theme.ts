/** Navy and marigold, taken from the Sambhal mark. Marigold is an accent, never text on white. */
export const color = {
  ink: '#14263F',
  inkSoft: '#4C5E77',
  navy: '#12336B',
  navyPressed: '#0C254F',
  navyTint: '#E8EEF8',
  marigold: '#E58A2B',
  marigoldTint: '#FDF1E2',
  marigoldInk: '#8A4A06',
  ground: '#F4F6FA',
  surface: '#FFFFFF',
  line: '#DCE3ED',
  red: '#B3231B',
  redPressed: '#8E1811',
  redTint: '#FCEBE9',
  green: '#1D6B45',
  greenTint: '#E6F4EC',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { control: 12, panel: 14 } as const;
export const type = { small: 14, body: 16, lead: 18, title: 22, large: 28 } as const;
