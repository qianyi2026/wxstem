# 叠宝石 微信小游戏

Cocos Creator 3.8 + TypeScript 的微信小游戏。当前为 **M3 八页贯通版本**：核心玩法闭环 + 40 关 + 金币商店/道具 + 设置开关 + 广告复活/增益 + 埋点全量接入；正式宝石图集与消除特效已接入，其余 UI 仍为代码几何占位。

## 环境

| 项目 | 版本 / 状态 |
| --- | --- |
| 引擎 | Cocos Creator 3.8.6（`package.json` 声明） |
| 语言 | TypeScript 5.9 严格模式 |
| 工具链 | Node.js >= 22.6（Node 原生 TS 类型擦除，无 ts-node/tsx 依赖） |
| 本机 | Node 22.23.4；**Cocos Creator 未安装；微信开发者工具未安装；无真实广告位 ID** |

## 快速开始

```bash
npm install            # 安装依赖并自动执行 npm run sync
npm run typecheck      # core / platform / tools / tests 类型检查
npm run typecheck:assets  # 页面脚本类型检查（types/cc.d.ts 提供最小 cc 声明）
npm test               # 单测（玩法 / 关卡 / 广告 / 商店 / 存档 / 埋点 / 平台）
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
│   │   ├── app/             # GameContext（平台/存档/埋点）、Feedback（音效/震动）、SceneRoutes
│   │   ├── pages/           # 8 个页面控制器
│   │   ├── ui/              # UiKit 占位、PatternArt 图集、MatchFx 消除特效
│   │   └── generated/       # sync 生成的 core/platform 镜像（gitignore）
│   └── resources/
│       ├── configs/         # sync 生成的关卡 JSON（gitignore）
│       ├── art/             # art:sync 接入的正式宝石图集与消除帧
│       └── audio/           # gen-sfx 生成的占位音效（可同名替换正式音频）
├── core/src/
│   ├── level/               # 关卡 schema、生成器、校验器、RNG
│   ├── game/stack-game.ts   # 对局状态机（纯 TS）
│   └── meta/                # 广告频控、金币商店、存档、埋点
├── platform/src/            # 微信能力适配 + Mock
├── configs/                 # 40 关 + JSON Schema
├── tools/                   # level-checker、包体门禁、sync、art:sync、gen-sfx
├── types/cc.d.ts            # 本机页面脚本检查用最小 cc 声明
└── tests/
```

`core/`、`platform/`、`configs/` 是唯一事实来源，`npm install` 会自动镜像到 `assets/` 内供 Creator 编译；也可手动 `npm run sync`。`npm run sync:check` 可检查镜像是否过期。

### core 层约束

禁止 `import 'cc'` / `'wx'`、禁止访问 `wx/window/document`；由 [tests/core-boundary.test.ts](tests/core-boundary.test.ts) 自动扫描。所有玩法、广告、商店、存档、埋点逻辑均可在 Node 中单测。

## 核心玩法

规则实现在 [core/src/game/stack-game.ts](core/src/game/stack-game.ts)：

- 方块有 `(layer, row, col)`，同格高层遮住低层，只有最上层可点击；
- 点击后进入收纳槽，按图案自动排序归位；
- 同图案满 3 个立即消除；
- 无倒计时、无体力；消除后槽位仍满（默认 7 格）即失败；
- 清空棋盘且槽位为空即通关；
- **点击当帧先执行 `StackGame.click()` 完成规则结算，返回的事件只驱动动画**。

对局接口：`click(blockId)`、`revive(3)`、`shufflePatterns(seed?)`、`addSlots(3)`、`getPatternCounts()`、`patternOf(blockId)`。

## 关卡

`configs/levels` 共 40 关（schemaVersion 2）：

- 图案种类 K：4 → 9，随关卡提升；
- 方块数 48 → 96（3 的倍数），设计时长 = 块数 × 1.25 秒，覆盖 60–120 秒；
- 层数 2–3 层，遮挡比例约 25% → 63%；
- 每种图案数量均为 3 的倍数，保证理论可清空。

```bash
npm run levels:check
npm run levels:gen   # 固定种子重生成 40 关
```

## 金币商店与道具

商店逻辑在 [core/src/meta/shop.ts](core/src/meta/shop.ts)，纯函数、可单测：

| 商品 | 价格 | 效果 |
| --- | --- | --- |
| 复活券 | 80 金币 | 失败时免广告复活，清 3 格 |
| 洗牌券 | 50 金币 | 局内免广告重排剩余图案 |
| 槽位券 | 60 金币 | 局内免广告临时 +3 槽位 |

- 金币来源：首次通关 +10、重复挑战 +2；
- 购买直接扣本地存档金币、库存写入 `save.items`，不足时提示差额；
- 局内优先用券（按钮显示「洗牌券 ×N」），没券再走激励视频；
- 道具使用埋点 `item_use`，购买埋点 `shop_purchase`。

## 广告

激励视频规则在 [core/src/meta/ads.ts](core/src/meta/ads.ts)：

| 点位 | 效果 | 单局次数 |
| --- | --- | --- |
| 失败复活 | 清空收纳槽 3 格后继续 | 1 |
| 局内增益·洗牌 | 重排剩余方块图案 | 2（与 +3 槽位共享） |
| 局内增益·+3 槽位 | 本局槽位 7 → 10 | 2（与洗牌共享） |

- 单局激励视频总上限 3 次；每日上限 20 次，写入本地存档；
- **无广告填充保底**：`resolveRewardedPlayback(false)` 仍发放权益，埋点以 `source=fallback` / `ad_fallback` 区分，保证玩家有出口；
- 失败弹窗按「复活券 → 激励视频 → 放弃并结算」顺序给出出口；
- 当前无真实广告位 ID，播放走 `MockPlatform.showRewardedVideo()`；替换 `GamePage.playRewarded()` 与 `AdRewardPopup.playDemo()` 中的广告位即可。

`ad-reward` 页展示两个点位的本局/今日剩余次数，并提供模拟播放入口，用于验收「看完发奖 / 无填充保底」两条链路。

## 存档与埋点

存档（[core/src/meta/save.ts](core/src/meta/save.ts)，key `diebaoshi.save.v1`）：解锁进度、每关最好步数/星级、金币、道具库存、每日广告使用量、音效/振动开关。`parseSave()` 对损坏数据回退默认值，并预留版本迁移入口。

埋点（[core/src/meta/analytics.ts](core/src/meta/analytics.ts)）已覆盖：

- 页面：`page_enter`（八个页面统一经 `GameContext.enterPage` 上报）、`home_enter`、`level_select`、`shop_enter`、`settings_enter`；
- 对局：`level_start`、`level_win`、`level_fail`、`level_giveup`；
- 广告：`ad_request`、`ad_result`、`ad_fallback`、`revive`、`boost`；
- 商店与设置：`shop_purchase`、`item_use`、`settings_change`、`privacy_click`；
- 其他：`app_launch`、`save_write`。

当前接内存 sink（`MemoryAnalytics`），后续替换为微信自定义分析上报。

## 页面

| 场景 | 控制器 | 状态 |
| --- | --- | --- |
| `boot` | `BootPage` | 读存档 → 首页 |
| `home` | `HomePage` | 开始/选关/商店/设置/广告说明 |
| `level-select` | `LevelSelectPage` | 40 关网格、解锁与星级、金币 |
| `game` | `GamePage` | 棋盘、收纳槽、入槽/消除动画、复活/增益（券 + 广告） |
| `result` | `ResultPage` | 星级、奖励明细、重试/下一关/商店/首页 |
| `shop` | `ShopPage` | 金币购买道具、库存展示 |
| `settings` | `SettingsPage` | 音效/振动实时生效、隐私入口占位、图集状态 |
| `ad-reward` | `AdRewardPopup` | 点位与剩余次数、Mock 播放入口、去局内/首页 |

八页互通：`boot → home`；`home → 选关/商店/设置/广告页/局内`；`选关 → 局内/首页`；`局内 → 首页/广告页`；`result → 局内/商店/首页`；`商店/设置/广告页 → 首页`。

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
- `npm test`：44 个用例全部通过（含新增商店购买/库存/解析用例与 Mock 震动）；
- `npm run levels:check`：40/40 通过，K 4–9、遮挡约 25%–63%、时长 60–120 秒；
- `npm run sync:check`：镜像一致；
- `npm run art:sync`：接入 26 张正式素材（9 棋盘 + 9 收纳槽 + 8 消除帧）；
- `npm run size:gate`：无构建产物，标注未验证。

未验证（环境缺口，如实标注）：

- Creator 编辑器内运行、场景挂载、页面跳转与动画节奏：本机无 Cocos Creator，未实际运行；
- 正式图集/音效在 Creator 中的导入效果与包体增量：未在编辑器中导入验证；
- 真机表现、主包体积、冷启动：无构建产物与微信开发者工具；
- 真实广告位与激励视频回调：无 AppID / 广告位 ID，仅 Mock 逻辑验证；
- 场景文件为手写占位，未在编辑器中打开验证。

## 后续

- 接入剩余 UI 图集（按钮/卡片/图标/数字/logo）与正式音频；
- 接入微信登录、真实广告位与激励视频回调；
- 支付与更多关卡内容；
- 在 Creator + 微信开发者工具中完成构建、包体与冷启动实测。
