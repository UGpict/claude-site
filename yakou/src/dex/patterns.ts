import { parse, type Cells } from '../sim/seeds';

export interface Species {
  id: number;
  name: string;
  ja: string;
  period: number;
  /** one line for the dex (4.5) */
  note: string;
  cells: Cells;
}

/** The 12 species (4.1, fixed). */
export const SPECIES: readonly Species[] = [
  { id: 1, name: 'Block', note: 'いちばん小さな静物。四つの光が寄り添って動かない。', ja: '石', period: 1, cells: parse(['OO', 'OO']) },
  { id: 2, name: 'Blinker', note: '縦と横を、ひと呼吸ごとに入れ替える。', ja: 'またたき', period: 2, cells: parse(['OOO']) },
  { id: 3, name: 'Glider', note: '4世代で形を戻しながら、斜めに泳いでいく。', ja: 'およぎ', period: 4, cells: parse(['.O.', '..O', 'OOO']) },
  { id: 4, name: 'Beehive', note: '六つの光が輪になって、静かに留まる。', ja: '巣', period: 1, cells: parse(['.OO.', 'O..O', '.OO.']) },
  { id: 5, name: 'Loaf', note: '巣の片側が、少しふくらんだ形。', ja: 'かたパン', period: 1, cells: parse(['.OO.', 'O..O', '.O.O', '..O.']) },
  { id: 6, name: 'Boat', note: '角をひとつ欠いた、小さな舟。', ja: '小舟', period: 1, cells: parse(['OO.', 'O.O', '.O.']) },
  { id: 7, name: 'Pond', note: '八つの光が囲む、まるい水たまり。', ja: '池', period: 1, cells: parse(['.OO.', 'O..O', 'O..O', '.OO.']) },
  { id: 8, name: 'Ship', note: '小舟より少し長い、動かない船。', ja: '船', period: 1, cells: parse(['OO.', 'O.O', '.OO']) },
  { id: 9, name: 'Toad', note: '二列の光が、跳ねるように揺れる。', ja: 'かえる', period: 2, cells: parse(['.OOO', 'OOO.']) },
  { id: 10, name: 'Beacon', note: '二つの石が、角でまたたき合う。', ja: '灯台', period: 2, cells: parse(['OO..', 'OO..', '..OO', '..OO']) },
  { id: 11, name: 'LWSS', note: '横へまっすぐ渡っていく、小さな群れ。', ja: '渡り', period: 4, cells: parse(['.O..O', 'O....', 'O...O', 'OOOO.']) },
  {
    id: 12, name: 'Pulsar', note: '3世代ごとに大きく脈打つ。四方どこから見ても同じ形。', ja: '脈', period: 3, cells: parse([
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
