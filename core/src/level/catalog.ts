/**
 * 40 关参数表（《玩法规格补充说明 v1.0》附录 A，唯一对账依据）。
 *
 * - 方块数：3 的倍数，48 → 96；
 * - 图案种类 K：4 → 9，分段递增不回退（第 6/11/16/26/31 关换段 +1）；
 * - 遮挡率：初始被遮挡方块占比，25% → 63%，全程不回退；
 * - 层数：2 → 4；
 * - 每 5 关的第 5 关为爽关：三项参数与前一关持平，靠布局友好提升通过率。
 */
export interface LevelSpec {
  readonly index: number;
  readonly blocks: number;
  readonly patterns: number;
  /** 遮挡率（百分数，如 25 表示 25%） */
  readonly occlusion: number;
  readonly layers: number;
}

export const LEVEL_SPECS: readonly LevelSpec[] = [
  { index: 1, blocks: 48, patterns: 4, occlusion: 25, layers: 2 },
  { index: 2, blocks: 51, patterns: 4, occlusion: 26, layers: 2 },
  { index: 3, blocks: 51, patterns: 4, occlusion: 28, layers: 2 },
  { index: 4, blocks: 54, patterns: 4, occlusion: 29, layers: 2 },
  { index: 5, blocks: 54, patterns: 4, occlusion: 29, layers: 2 },
  { index: 6, blocks: 54, patterns: 5, occlusion: 31, layers: 2 },
  { index: 7, blocks: 57, patterns: 5, occlusion: 33, layers: 2 },
  { index: 8, blocks: 57, patterns: 5, occlusion: 35, layers: 2 },
  { index: 9, blocks: 60, patterns: 5, occlusion: 37, layers: 2 },
  { index: 10, blocks: 60, patterns: 5, occlusion: 37, layers: 2 },
  { index: 11, blocks: 60, patterns: 6, occlusion: 39, layers: 2 },
  { index: 12, blocks: 63, patterns: 6, occlusion: 41, layers: 2 },
  { index: 13, blocks: 63, patterns: 6, occlusion: 43, layers: 3 },
  { index: 14, blocks: 66, patterns: 6, occlusion: 45, layers: 3 },
  { index: 15, blocks: 66, patterns: 6, occlusion: 45, layers: 3 },
  { index: 16, blocks: 66, patterns: 7, occlusion: 47, layers: 3 },
  { index: 17, blocks: 69, patterns: 7, occlusion: 49, layers: 3 },
  { index: 18, blocks: 69, patterns: 7, occlusion: 51, layers: 3 },
  { index: 19, blocks: 72, patterns: 7, occlusion: 53, layers: 3 },
  { index: 20, blocks: 72, patterns: 7, occlusion: 53, layers: 3 },
  { index: 21, blocks: 72, patterns: 7, occlusion: 54, layers: 3 },
  { index: 22, blocks: 75, patterns: 7, occlusion: 56, layers: 3 },
  { index: 23, blocks: 75, patterns: 7, occlusion: 57, layers: 3 },
  { index: 24, blocks: 78, patterns: 7, occlusion: 58, layers: 3 },
  { index: 25, blocks: 78, patterns: 7, occlusion: 58, layers: 3 },
  { index: 26, blocks: 78, patterns: 8, occlusion: 59, layers: 3 },
  { index: 27, blocks: 81, patterns: 8, occlusion: 60, layers: 3 },
  { index: 28, blocks: 81, patterns: 8, occlusion: 61, layers: 3 },
  { index: 29, blocks: 84, patterns: 8, occlusion: 62, layers: 4 },
  { index: 30, blocks: 84, patterns: 8, occlusion: 62, layers: 4 },
  { index: 31, blocks: 84, patterns: 9, occlusion: 62, layers: 4 },
  { index: 32, blocks: 87, patterns: 9, occlusion: 63, layers: 4 },
  { index: 33, blocks: 87, patterns: 9, occlusion: 63, layers: 4 },
  { index: 34, blocks: 90, patterns: 9, occlusion: 63, layers: 4 },
  { index: 35, blocks: 90, patterns: 9, occlusion: 63, layers: 4 },
  { index: 36, blocks: 90, patterns: 9, occlusion: 63, layers: 4 },
  { index: 37, blocks: 93, patterns: 9, occlusion: 63, layers: 4 },
  { index: 38, blocks: 93, patterns: 9, occlusion: 63, layers: 4 },
  { index: 39, blocks: 96, patterns: 9, occlusion: 63, layers: 4 },
  { index: 40, blocks: 96, patterns: 9, occlusion: 63, layers: 4 },
];
