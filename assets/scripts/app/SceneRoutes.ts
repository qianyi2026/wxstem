/**
 * 场景路由常量：与 assets/scenes 下的场景文件名保持一致。
 * 改场景文件名时同步修改这里，避免各处硬编码字符串。
 */
export const SceneRoutes = {
  boot: 'boot',
  home: 'home',
  levelSelect: 'level-select',
  game: 'game',
  result: 'result',
  shop: 'shop',
  settings: 'settings',
  adReward: 'ad-reward',
} as const;

export type SceneRoute = (typeof SceneRoutes)[keyof typeof SceneRoutes];
