/** 关卡数据的基础结构（供 types / generator / validator / 运行时共用） */

export interface BlockDef {
  readonly id: string;
  readonly layer: number;
  readonly row: number;
  readonly col: number;
  readonly pattern: number;
}

export interface LevelConfig {
  /** 数据结构版本，M2 起为 2 */
  readonly schemaVersion: 2;
  readonly id: string;
  readonly name: string;
  readonly rows: number;
  readonly cols: number;
  readonly layers: number;
  /** 图案种类数 K（4 ~ 9） */
  readonly patternCount: number;
  readonly blocks: readonly BlockDef[];
  /** 设计目标时长（秒），60 ~ 120 */
  readonly estimatedSeconds: number;
  readonly seed: number;
}
