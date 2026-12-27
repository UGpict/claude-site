import { parse, type Cells } from '../sim/seeds';

export interface Species {
  id: number;
  name: string;
  ja: string;
  period: number;
  cells: Cells;
}

/** The 12 species (4.1, fixed). */
export const SPECIES: readonly Species[] = [
  { id: 1, name: 'Block', ja: '石', period: 1, cells: parse(['OO', 'OO']) },
  { id: 2, name: 'Blinker', ja: 'またたき', period: 2, cells: parse(['OOO']) },
  { id: 3, name: 'Glider', ja: 'およぎ', period: 4, cells: parse(['.O.', '..O', 'OOO']) },
  { id: 4, name: 'Beehive', ja: '巣', period: 1, cells: parse(['.OO.', 'O..O', '.OO.']) },
  { id: 5, name: 'Loaf', ja: 'かたパン', period: 1, cells: parse(['.OO.', 'O..O', '.O.O', '..O.']) },
  { id: 6, name: 'Boat', ja: '小舟', period: 1, cells: parse(['OO.', 'O.O', '.O.']) },
  { id: 7, name: 'Pond', ja: '池', period: 1, cells: parse(['.OO.', 'O..O', 'O..O', '.OO.']) },
  { id: 8, name: 'Ship', ja: '船', period: 1, cells: parse(['OO.', 'O.O', '.OO']) },
  { id: 9, name: 'Toad', ja: 'かえる', period: 2, cells: parse(['.OOO', 'OOO.']) },
  { id: 10, name: 'Beacon', ja: '灯台', period: 2, cells: parse(['OO..', 'OO..', '..OO', '..OO']) },
  { id: 11, name: 'LWSS', ja: '渡り', period: 4, cells: parse(['.O..O', 'O....', 'O...O', 'OOOO.']) },
  {
    id: 12, name: 'Pulsar', ja: '脈', period: 3, cells: parse([
      '..OOO...OOO..',
      '.............',
      'O....O.O....O',
      'O....O.O....O',
      'O....O.O....O',
      '..OOO...OOO..',
      '.............',
      '..OOO...OOO..',
      'O....O.O....O',
      'O....O.O....O',
      'O....O.O....O',
      '.............',
      '..OOO...OOO..',
    ]),
  },
];
