# 叠宝石 微信小游戏

Cocos Creator 3.8 + TypeScript 的微信小游戏。当前为 **M2 核心玩法闭环**：分层堆叠取块 → 7 格收纳槽自动归位 → 同图案满 3 消除 → 清场通关；含 40 关配置、五个可跳转页面、激励视频点位与本地存档/埋点骨架。

## 环境

| 项目 | 版本 / 状态 |
| --- | --- |
| 引擎 | Cocos Creator 3.8.6（`package.json` 声明） |
| 语言 | TypeScript 5.9 严格模式 |
| 工具链 | Node.js >= 22.6（Node 原生 TS 类型擦除，无 ts-node/tsx 依赖） |
| 本机 | Node 22.23.4；**Cocos Creator 未安装；微信开发者工具未安装；无真实广告位 ID** |

## 快速开始

```bash
npm install        # 安装依赖并自动执行 npm run sync
npm run typecheck  # 纯 TS 类型检查
npm test           # 单测（核心玩法 / 关卡 / 广告 / 存档 / 埋点）
npm run levels:check  # 40 关校验
npm run verify        # 以上全部
```

首次用 Cocos Creator 打开：

1. 用 Creator 3.8.6 打开仓库根目录，等待生成 `temp/`、`library/` 与 `.meta`；
2. **把页面组件挂到场景**：`BootPage` / `HomePage` / `LevelSelectPage` / `GamePage` / `ResultPage` / `ShopPage` / `SettingsPage` / `AdRewardPopup` 分别挂到对应场景的 Canvas（或在 Canvas 下新建节点挂载）。M1 手写场景未在编辑器中验证，如异常可用编辑器新建空场景同名覆盖；
3. 项目设置 → 构建：把 8 个场景加入构建列表，`boot` 设为启动场景；
4. 构建微信小游戏到 `build/wechatgame`，再执行 `npm run size:gate`。

## 目录

```text
叠宝石/
├── assets/
│   ├── scenes/              # 8 个场景占位
│   ├── scripts/
│   │   ├── app/             # GameContext（平台/存档/埋点）、SceneRoutes
│   │   ├── pages/           # 8 个页面控制器
│   │   ├── ui/              # UiKit：几何占位素材与按钮/文字
│   │   └── generated/       # sync 生成的 core/platform 镜像（gitignore）
│   └── resources/configs/   # sync 生成的关卡 JSON（gitignore）
├── core/src/
│   ├── level/               # 关卡 schema、生成器、校验器、RNG
│   ├── game/stack-game.ts   # 对局状态机（纯 TS）
│   └── meta/                # 广告频控、存档、埋点
├── platform/src/            # 微信能力适配 + Mock
├── configs/                 # 40 关 + JSON Schema
├── tools/                   # level-checker、包体门禁、sync
└── tests/
```

`core/`、`platform/`、`configs/` 是唯一事实来源，`npm install` 会自动镜像到 `assets/` 内供 Creator 编译；也可手动 `npm run sync`。`npm run sync:check` 可检查镜像是否过期。

### core 层约束

禁止 `import 'cc'` / `'wx'`、禁止访问 `wx/window/document`；由 [tests/core-boundary.test.ts](tests/core-boundary.test.ts) 自动扫描。所有玩法、广告、存档、埋点逻辑均可在 Node 中单测。

## 核心玩法

规则实现在 [core/src/game/stack-game.ts](core/src/game/stack-game.ts)：

- 方块有 `(layer, row, col)`，同格高层遮住低层，只有最上层可点击；
- 点击后进入收纳槽，按图案自动排序归位；
- 同图案满 3 个立即消除；
- 无倒计时、无体力；消除后槽位仍满（默认 7 格）即失败；
- 清空棋盘且槽位为空即通关；
- **点击当帧先执行 `StackGame.click()` 完成规则结算，返回的事件只驱动动画**。

对局接口：`click(blockId)`、`revive(3)`、`shufflePatterns(seed?)`、`addSlots(3)`、`getPatternCounts()`。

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

校验项：尺寸/层数/坐标/重复格/图案范围、图案种类与 K 一致、数量为 3 的倍数、单关 ≤96 块、时长 60–120 秒，并输出遮挡比例。

## 广告

激励视频规则在 [core/src/meta/ads.ts](core/src/meta/ads.ts)：

| 点位 | 效果 | 单局次数 |
| --- | --- | --- |
| 失败复活 | 清空收纳槽 3 格后继续 | 1 |
| 局内增益·洗牌 | 重排剩余方块图案 | 2（与 +3 槽位共享） |
| 局内增益·+3 槽位 | 本局槽位 7 → 10 | 2（与洗牌共享） |

- 单局激励视频总上限 3 次；每日上限 20 次，写入本地存档；
- **无广告填充保底**：`resolveRewardedPlayback(false)` 仍发放权益，埋点以 `source=fallback` 区分，保证玩家有出口；
- 当前无真实广告位 ID，局内使用 `MockPlatform.showRewardedVideo()` 走通逻辑，后续替换 `GamePage.playRewarded()` 中的广告位 ID 即可。

## 存档与埋点

存档（[core/src/meta/save.ts](core/src/meta/save.ts)，key `diebaoshi.save.v1`）：解锁进度、每关最好步数/星级、金币、每日广告使用量、音效/振动开关。`parseSave()` 对损坏数据回退默认值，并预留版本迁移入口。

埋点（[core/src/meta/analytics.ts](core/src/meta/analytics.ts)）：`app_launch`、`level_start/win/fail`、`ad_request/result`、`revive`、`boost`、`save_write`；当前接内存 sink，后续替换为微信自定义分析上报。

## 页面

| 场景 | 控制器 | 状态 |
| --- | --- | --- |
| `boot` | `BootPage` | 读存档 → 首页 |
| `home` | `HomePage` | 开始/选关/商店/设置 |
| `level-select` | `LevelSelectPage` | 40 关网格、解锁与星级 |
| `game` | `GamePage` | 棋盘、收纳槽、复活/增益浮层 |
| `result` | `ResultPage` | 重试/下一关/回首页 |
| `shop` | `ShopPage` | 入口占位 |
| `settings` | `SettingsPage` | 音效/振动开关落存档 |
| `ad-reward` | `AdRewardPopup` | 弹窗占位（实际以局内浮层接入） |

美术为代码绘制的几何占位：交互主色 `#178E85`，9 种图案按轮廓族（圆/方/三角/菱形/六边/五边/星/十字/环）区分，待正式图集导出后替换 [UiKit.ts](assets/scripts/ui/UiKit.ts)。

## M2 验收

已实测：

- `npm run typecheck`：通过；
- `npm test`：38 个用例全部通过（生成器/HUD 无关的规则、遮挡、图案倍数、点击遮挡、三消、爆槽、复活、洗牌、+3 槽位、广告频控、存档、埋点、40 关配置）；
- `npm run levels:check`：40/40 通过，K 4–9、遮挡约 25%–63%、时长 60–120 秒。

未验证（环境缺口，如实标注）：

- Creator 编辑器内运行、场景挂载与页面跳转：本机无 Cocos Creator，未实际运行；
- 真机表现、主包体积、冷启动：无构建产物与微信开发者工具；
- 真实广告位：无 AppID / 广告位 ID，仅 Mock 逻辑验证；
- 场景文件为手写占位，未在编辑器中打开验证。

## 后续（M3）

- 用正式图集替换几何占位，补动画/音效；
- 接入微信登录、真实广告位与激励视频回调；
- 商店/支付与更多关卡内容；
- 在 Creator + 微信开发者工具中完成构建、包体与冷启动实测。
