# 叠宝石 微信小游戏

Cocos Creator 3.8 + TypeScript 的微信小游戏。当前为 **M3 八页贯通版本**，并已按《玩法规格补充说明 v1.0》对齐核心判定、经济、广告频控与附录 A 关卡参数；正式宝石图集与消除特效已接入，其余 UI 仍为代码几何占位。

## 环境

| 项目 | 版本 / 状态 |
| --- | --- |
| 引擎 | Cocos Creator 3.8.6（`package.json` 声明） |
| 语言 | TypeScript 5.9 严格模式 |
| 工具链 | Node.js >= 22.6（Node 原生 TS 类型擦除，无 ts-node/tsx 依赖） |
| 本机 | Node 22.23.4；**Cocos Creator 未安装；微信开发者工具未安装；无真实广告位 ID** |
| 最低环境 | 微信 8.0.0 / 基础库 **2.1.0**（实际使用最高 API 为 `wx.vibrateShort`）；低于阈值只禁用广告入口并走金币降级，游戏可玩，见 [Q-09 回填](docs/wechat-api-compat.md) |

## 快速开始

```bash
npm install            # 安装依赖并自动执行 npm run sync
npm run typecheck      # core / platform / tools / tests 类型检查
npm run typecheck:assets  # 页面脚本类型检查（types/cc.d.ts 提供最小 cc 声明）
npm test               # 单测（玩法 / 关卡 / 广告 / 商店 / 存档 / 经济 / 平台）
npm run levels:check   # 40 关校验
npm run verify         # 以上全部 + 包体门禁（无构建产物时标注未验证）
npm run art:sync       # 从 /home/trae/diebaoshi/art-final 接入正式图集
```

首次用 Cocos Creator 打开：

1. 用 Creator 3.8.6 打开仓库根目录，等待生成 `temp/`、`library/` 与 `.meta`；
2. **把页面组件挂到场景**：`BootPage` / `HomePage` / `LevelSelectPage` / `GamePage` / `ResultPage` / `ShopPage` / `SettingsPage` / `AdRewardPopup` 分别挂到对应场景的 Canvas（或在 Canvas 下新建节点挂载）。场景文件为手写占位，未在编辑器中验证；
3. 项目设置 → 构建：把 8 个场景加入构建列表，`boot` 设为启动场景；
4. 构建微信小游戏到 `build/wechatgame`，再执行 `npm run size:gate`。

## 目录

```text
叠宝石/
├── assets/
│   ├── scenes/              # 8 个场景占位
│   ├── scripts/
│   │   ├── app/             # GameContext（平台/存档/对局/结算）、Feedback（音效/震动）、SceneRoutes
│   │   ├── pages/           # 8 个页面控制器
│   │   ├── ui/              # UiKit 占位、PatternArt 图集、MatchFx 消除特效
│   │   └── generated/       # sync 生成的 core/platform 镜像（gitignore）
│   └── resources/
│       ├── configs/         # sync 生成的关卡 JSON（gitignore）
│       ├── art/             # art:sync 接入的正式宝石图集与消除帧
│       └── audio/           # gen-sfx 生成的占位音效（可同名替换正式音频）
├── core/src/
│   ├── level/               # 关卡 schema、附录 A 参数表、生成器、校验器、RNG
│   ├── game/stack-game.ts   # 对局状态机（纯 TS）
│   └── meta/                # 广告频控、金币商店、经济、存档、埋点接口
├── platform/src/            # 微信能力适配 + Mock
├── configs/                 # 40 关 + JSON Schema
├── tools/                   # level-checker、包体门禁、sync、art:sync、gen-sfx
├── types/cc.d.ts            # 本机页面脚本检查用最小 cc 声明
└── tests/
```

`core/`、`platform/`、`configs/` 是唯一事实来源，`npm install` 会自动镜像到 `assets/` 内供 Creator 编译。

### core 层约束

禁止 `import 'cc'` / `'wx'`、禁止访问 `wx/window/document`；由 [tests/core-boundary.test.ts](tests/core-boundary.test.ts) 自动扫描。所有玩法、广告、商店、经济、存档逻辑均可在 Node 中单测。

## 核心玩法（对齐 v1.0）

规则实现在 [core/src/game/stack-game.ts](core/src/game/stack-game.ts)：

- 方块有 `(layer, row, col)`，同格高层遮住低层，只有最上层可点击；
- 点击后进入收纳槽，按「同图案相邻、图案首次入槽顺序」自动聚合；
- 同图案满 3 个立即消除；
- **单次入槽后的判定顺序固定**：① 三消 → ② 清场通关 → ③ 槽内数量 == 当前上限则失败；
- 移除类操作（复活、撤回、移出、洗牌、+3 槽）**永不触发失败判定**；
- 收纳槽 7 格；+3 槽本局永久有效、**不可叠加**，上限恒为 10；
- 失败复活按 **Q-01 固定算法**清 3 格：每次取数量最多的图案（并列取最早入槽），移除该图案最早入槽的 1 个，循环 3 次；不触发三消、不发金币；
- **撤回**（R-03）：退回仍在槽内、入槽最晚的 1 个方块，恢复原层与原遮挡，已消除的不回溯；本局 ≤3 次；
- **移出**（R-03）：把槽内数量最多图案的全部方块（恒为 2 个）搬回场上最高层之上新开的一层，可立即再点；槽内每种各 1 个时置灰；本局 ≤1 次；
- **洗牌**：道具与广告两个来源合计 ≤2 次/局，第 3 次两个入口都不可用；
- **连击**（R-02）：相邻两次消除间隔 ≤4s 记为连续，累计 3 次即 3 连击。

对局接口：`click(blockId, now?)`、`revive(3)`、`undoLastPick()`、`removeFromTray()`、`shufflePatterns(seed?)`、`addSlots(3)`、`getPatternCounts()`、`patternOf(blockId)`、`placementOf(blockId)`、`maxCombo`、`undoUsed` / `removeUsed` / `shuffleUsed`、`slotBoostApplied`。

## 关卡（附录 A 为唯一口径）

`configs/levels` 共 40 关（schemaVersion 2），由 [LEVEL_SPECS](core/src/level/catalog.ts) 逐关生成：

- 方块数 48 → 96（3 的倍数），图案种类 K 4 → 9，遮挡率 25% → 63%，层数 2 → 4；
- 每 5 关为爽关：方块数、图案种类、遮挡率与前一关持平，靠布局友好提升通过率；
- 每 5 关与第 1 关保证「起手可点方块中存在 3 个同图案」；
- 每种图案数量为 3 的倍数；时长按 1.25 秒/块估算，落在 60–120 秒。

```bash
npm run levels:check
npm run levels:gen   # 固定种子按附录 A 重生成 40 关
```

单测会逐关对账附录 A 的方块数 / 图案种类 / 层数，遮挡率允许 ±1pp 取整误差。

## 经济（Q-07 / Q-08）

- 初始金币 **100**；初始道具 撤回 2 / 洗牌 1 / 移出 1；
- 首通 1★/2★/3★ = **20/30/40**，重玩通关固定 **10**；失败 0；
- **星级（R-02）**：通关即 1★；未使用道具且未复活 = 2★；再达成一次 ≥3 连击 = 3★；**复活后最高 1★**（即使打出连击也不升）；**广告增益（洗牌 / +3 槽）不计入「使用道具」**，不降星；
- 首通 2★ 及以上额外 1 个道具，爽关再 +1；
- 金币上限 999999、道具每种上限 99，均做钳制；
- 广告不可用时金币降级：复活 **50**、增益 **30**。

商店（[core/src/meta/shop.ts](core/src/meta/shop.ts)）：

| 商品 | 价格 | 效果 |
| --- | --- | --- |
| 撤回 | 60 | 退回仍在槽内、入槽最晚的 1 个（≤3 次/局） |
| 洗牌 | 80 | 重排场上剩余图案（与广告洗牌合计 ≤2 次/局） |
| 移出 | 100 | 数量最多图案的 2 个搬回场上新顶层（≤1 次/局） |

> 道具与星级口径已按 v1.1 R-02 / R-03 定稿实现，无待确认项。

## 广告与频控

规则在 [core/src/meta/ads.ts](core/src/meta/ads.ts)，口径与 v1.0 一致：

| 点位 | 效果 | 单局次数 |
| --- | --- | --- |
| 失败复活 | 清空收纳槽 3 格后继续 | 1（独立） |
| 局内增益·洗牌 | 重排剩余方块图案 | 2（与 +3 槽共享） |
| 局内增益·+3 槽 | 槽位 7 → 10，本局永久、不可叠加 | 2（与洗牌共享） |

- 单局广告总上限 3 次，第 4 次在客户端直接拦截；每日 20 次；
- 洗牌不区分来源：道具 + 广告合计 ≤2 次；+3 槽仅广告来源且本局只生效 1 次；
- 每日计数按设备本地日期**单调比较**重置：前拨重置、回拨不重置；
- 未看完广告不发奖、不计次数、不占额度；
- 广告不可用（无填充 / 5s 超时 / 基础库过低）时走金币降级：复活 50、增益 30；金币不足则回到「重试本关 / 返回首页」；
- 局内只展示增益剩余 N/2；每日次数耗尽仅 toast 提示；
- 当前无真实广告位 ID，播放走 `MockPlatform.showRewardedVideo()`；替换 `GamePage.playRewarded()` 与 `ResultPage.reviveByAd()` 中的广告位即可。

## 存档与采集（Q-12 / Q-13）

- 仅本地单键 `save_v1`，不跨端；字段含 `version`、`levelProgress`（内部名 `unlockedLevel`）、`coins`、`levelStars[40]`、`levelFirstClear[40]`、`levels`（明细）、`items{undo,shuffle,remove}`、`tutorialDone`、`adDailyDate`、`adDailyCount`、`adTotalUsed`、`settings{sound,vibrate}`；
- 越界钳制：关卡 [1,40]、金币 [0,999999]、每日 [0,20]、道具 [0,99]、星级 [0,3]；
- **首版零采集、零上报**：`GameContext.analytics` 使用 `NoopAnalytics`，保留全部埋点调用接口但不做任何上报；无远端配置、无云存档、无第三方统计；
- 隐私声明：本游戏不收集、不上传任何个人信息，所有进度仅保存在本机（设置页为入口占位）。

## 页面

| 场景 | 控制器 | 状态 |
| --- | --- | --- |
| `boot` | `BootPage` | 读存档、环境版本检查（低版本提示后仍可玩） |
| `home` | `HomePage` | 有进度时主按钮为「继续第 N 关」；选关/商店/设置/广告 |
| `level-select` | `LevelSelectPage` | 40 关网格、解锁与星级 |
| `game` | `GamePage` | 棋盘、收纳槽、入槽/消除动画、增益（券 / 广告 / 金币降级）、撤回/移出、新手引导 |
| `result` | `ResultPage` | **一页两态**：通关（星级/金币/道具）与失败（A/B/B′/C 四套按钮） |
| `shop` | `ShopPage` | 撤回/洗牌/移出购买与库存 |
| `settings` | `SettingsPage` | 音效/振动实时生效、隐私声明入口、图集状态 |
| `ad-reward` | `AdRewardPopup` | 广告弹窗（遮罩层）：点位说明、剩余次数、Mock 播放入口 |

失败页不出现「失败」字样，标题为「差一点，再来一次」；任何状态下「重试本关」与「返回首页」至少一个可点，实际两者始终可点。

## 新手引导（P0）

第 1 关首次进入时播放三步不阻断引导（[GamePage.ts](assets/scripts/pages/GamePage.ts)）：

1. 高亮 1 个可点击方块，提示放入收纳槽；
2. 高亮另外 2 个同图案可点方块，触发第一次三消；
3. 文案「收纳槽放满 7 个就结束本局」，2 秒后自动结束。

无全屏遮罩、不锁输入；引导开始 2 秒后右上角出现「跳过」，任意结束方式都会写 `tutorialDone`，之后不再出现。

## 美术与音效

- **正式图集已接入**：`npm run art:sync` 从 `/home/trae/diebaoshi/art-final/ui` 取 `tile_gem01..09`（棋盘 + `_slot` 收纳槽）与 `fx_match_burst_00..07`（消除帧），共 26 张，落在 `assets/resources/art/`；
- 运行时 [PatternArt.ts](assets/scripts/ui/PatternArt.ts) 先画占位保证首帧，`SpriteFrame` 异步加载成功后原地替换；缺图时回退棋盘图或几何占位；
- 消除特效由 [MatchFx.ts](assets/scripts/ui/MatchFx.ts) 播放帧序列，帧不全时回退图案残影；
- 其余 UI 素材（按钮底、卡片、图标、数字、logo、三种 atlas 打包图）尚未接入，仍用 UiKit 几何占位：主色 `#178E85`，9 种图案轮廓族为 方/圆/星/三角/六边/十字/菱形/水滴/月；
- 音效为 [tools/gen-sfx.mjs](tools/gen-sfx.mjs) 生成的占位 WAV（tap/pick/match/fail/win），正式音频同名替换即可；音效与震动开关在设置页实时生效。

## M3 验收

已实测：

- `npm run typecheck`：通过（core / platform / tools / tests）；
- `npm run typecheck:assets`：通过（页面脚本 + 最小 cc 声明）；
- `npm test`：58 个用例全部通过（含复活算法、判定顺序、+3 不可叠加、R-03 撤回/移出/洗牌上限、R-02 星级四态与连击、广告频控与降级、经济与商店、存档钳制、附录 A 与 R-01 对账）；
- `npm run levels:check`：40/40 通过，方块数 48–96、K 4–9、层数 2–4、遮挡 25%–63%；
- `npm run sync:check`：镜像一致；
- `npm run art:sync`：接入 26 张正式素材（9 棋盘 + 9 收纳槽 + 8 消除帧）；
- `npm run size:gate`：无构建产物，标注未验证。

未验证（环境缺口，如实标注）：

- Creator 编辑器内运行、场景挂载、页面跳转、动画节奏与新手引导表现：本机无 Cocos Creator，未实际运行；
- 正式图集/音效在 Creator 中的导入效果与包体增量：未在编辑器中导入验证；
- 真机表现、主包体积、冷启动、5 秒广告超时：无构建产物与微信开发者工具；
- 真实广告位与激励视频回调：无 AppID / 广告位 ID，仅 Mock 逻辑验证；
- 场景文件为手写占位，未在编辑器中打开验证。

## 后续

- 接入剩余 UI 图集（按钮/卡片/图标/数字/logo）与正式音频；
- 接入微信登录、真实广告位与激励视频回调；
- 在 Creator + 微信开发者工具中完成构建、包体与冷启动实测。
