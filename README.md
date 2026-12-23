# 叠宝石 微信小游戏

Cocos Creator 3.8 + TypeScript 的微信小游戏。当前为 **M3 版本（7 个场景 + 广告遮罩层）**，已按《玩法规格补充说明 v1.1》对齐核心判定、星级、道具、经济、广告频控与附录 A 关卡参数，并完成 R1 测试报告 14 条缺陷修复；正式宝石图集与消除特效已接入，其余 UI 仍为代码几何占位。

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
2. **把页面组件挂到场景**：`BootPage` / `HomePage` / `LevelSelectPage` / `GamePage` / `ResultPage` / `ShopPage` / `SettingsPage` 分别挂到对应场景的 Canvas（广告为局内/结算页上的遮罩层，不需要独立场景）（或在 Canvas 下新建节点挂载）。场景文件为手写占位，未在编辑器中验证；
3. 项目设置 → 构建：把 7 个场景加入构建列表，`boot` 设为启动场景；
4. 构建微信小游戏到 `build/wechatgame`，再执行 `npm run size:gate`。

## 目录

```text
叠宝石/
├── assets/
│   ├── scenes/              # 7 个场景占位（广告为遮罩层，无独立场景）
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
- 广告位 ID 从 `configs/ads.json`（镜像到 `assets/resources/configs/ads.json`）读取，`revive` / `boost` 各一个字段；**留空时广告入口置灰并走金币/道具兜底，不报错不卡死**；
- 填写方式：在微信后台「流量主 → 广告位管理」创建激励视频广告位，把 ID 填入 `configs/ads.json` 对应字段（例如 `{"revive":"adunit-xxxxxxxx","boost":"adunit-yyyyyyyy"}`），执行 `npm run sync` 后重新构建；启动时会校验配置，空值/`mock-` 只打印告警并在启动页提示，不阻断进入游戏；
- 激励视频三态：`watched` 发奖并计次、`closed` 不发奖不扣币不占额度、`unavailable` 才切金币降级；
- 广告以遮罩层出现（[AdMask.ts](assets/scripts/ui/AdMask.ts)），不切换场景；无内置自测页、无「模拟播放」入口。

## 存档与采集（Q-12 / Q-13）

- 仅本地单键 `save_v1`，不跨端；字段含 `version`、`levelProgress`（内部名 `unlockedLevel`）、`coins`、`levelStars[40]`、`levelFirstClear[40]`、`levels`（明细）、`items{undo,shuffle,remove}`、`tutorialDone`、`adDailyDate`、`adDailyCount`、`adTotalUsed`、`settings{sound,vibrate}`；
- 越界钳制：关卡 [1,40]、金币 [0,999999]、每日 [0,20]、道具 [0,99]、星级 [0,3]；
- **首版零采集、零上报**：`GameContext.analytics` 使用 `NoopAnalytics`，保留全部埋点调用接口但不做任何上报；无远端配置、无云存档、无第三方统计；
- 隐私声明：本游戏不收集、不上传任何个人信息，所有进度仅保存在本机；设置页「隐私政策」打开可配置的真实政策页（`configs/privacy.json`，当前为正式 `compliance/privacy.json` 的 13 个分节，支持 paragraph / list / note / table 四种块，每页一节分页展示；配置缺失时使用内置兜底文案）。

## 页面

| 场景 | 控制器 | 状态 |
| --- | --- | --- |
| `boot` | `BootPage` | 读存档、环境版本检查（低版本提示后仍可玩） |
| `home` | `HomePage` | 有进度时主按钮为「继续第 N 关」；选关/商店/设置 |
| `level-select` | `LevelSelectPage` | 40 关网格、解锁与星级 |
| `game` | `GamePage` | 棋盘、收纳槽、入槽/消除动画、增益（券 / 广告 / 金币降级）、撤回/移出、新手引导 |
| `result` | `ResultPage` | **一页两态**：通关（星级/金币/道具）与失败（A/B/B′/C 四套按钮） |
| `shop` | `ShopPage` | 撤回/洗牌/移出购买与库存 |
| `settings` | `SettingsPage` | 音效/振动实时生效、隐私政策（可配置文案）、图集状态 |

广告弹窗不占独立场景，作为遮罩层覆盖在局内与结算页之上；局内「返回」会二次确认，避免误触丢进度。

失败页不出现「失败」字样，标题为「差一点，再来一次」，槽位上限按 7 或 10 动态显示；任何状态下「重试本关」与「返回首页」至少一个可点，实际两者始终可点。

## 新手引导（P0）

第 1 关首次进入时播放三步不阻断引导（[GamePage.ts](assets/scripts/pages/GamePage.ts)）：

1. 高亮 1 个可点击方块，提示放入收纳槽；
2. 高亮另外 2 个同图案可点方块，触发第一次三消；
3. 文案「收纳槽放满 7 / 10 个就结束本局」（按当前槽位上限），2 秒后自动结束。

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
- `npm test`：81 个用例全部通过（含复活算法、判定顺序、+3 不可叠加、R-03 撤回/移出/洗牌上限、R-02 星级四态与连击、广告三态与降级、经济与商店、存档 levelProgress 与钳制、D-15 复活自校验、D-16 遮罩拦截、D-17 节流锁、R3 存档写入重试与不重复发奖、R4 并发写入只落最新快照与扣费不重复、微信激励视频三态、广告配置/隐私文档校验、附录 A 与 R-01 对账）；
- `npm run levels:check`：40/40 通过，方块数 48–96、K 4–9、层数 2–4、遮挡 25%–63%；
- `npm run sync` / `sync:check`：镜像一致（`verify` 首步会自动 sync，交付快照已带 sync 产物）；
- `npm run art:sync`：接入 26 张正式素材（9 棋盘 + 9 收纳槽 + 8 消除帧）；
- `npm run size:gate`：无构建产物，标注未验证。

未验证（环境缺口，如实标注）：

- Creator 编辑器内运行、场景挂载、页面跳转、动画节奏与新手引导表现：本机无 Cocos Creator，未实际运行；
- 正式图集/音效在 Creator 中的导入效果与包体增量：未在编辑器中导入验证；
- 真机表现、主包体积、冷启动、5 秒广告超时：无构建产物与微信开发者工具；
- 真实广告位与激励视频回调：`configs/ads.json` 仍为空，需填微信后台真实广告位 ID 后真机验证；当前广告入口按配置缺失置灰并走金币/道具兜底；
- 场景文件为手写占位，未在编辑器中打开验证。

## R3 存档写入容错

`GameContext.persist()` 不再直接 `await storage.set`，改为走 [SavePersister](core/src/meta/persistence.ts)（纯 TS，可在 Node 单测）：

- 每次写入包 `try/catch`，失败后等一帧（`setTimeout(0)`）重试一次，最多写 2 次；
- 二次失败不抛错、不回滚内存态，返回 `false` 并置 `pendingSave=true`；
- 每次写入都写当前全量快照，所以「下次写入」天然会把未落盘的改动续上；局内进入时若 `pendingSave` 为真会再试一次；
- 重试只重写同一份快照，不会重复执行发奖/计次逻辑；
- 写入串行 + 请求序号：过期请求在重试前直接丢弃（R4 见下）。

关键节点的失败提示（都不阻断继续玩）：

| 节点 | 位置 | 表现 |
| --- | --- | --- |
| 通关奖励 | [ResultPage.ts](assets/scripts/pages/ResultPage.ts) 读 `lastResult.saveOk` | 奖励照常显示，底部提示「存档保存失败，奖励已保留，稍后自动重试」 |
| 广告发奖 | [GamePage.ts](assets/scripts/pages/GamePage.ts)、[ResultPage.ts](assets/scripts/pages/ResultPage.ts) | 增益/复活立即生效，提示同上；复活回局内后由 GamePage 进局时补一次重试与提示 |
| 商店购买 | [ShopPage.ts](assets/scripts/pages/ShopPage.ts) | 道具与金币照常变化，提示「已购买 X；存档保存失败，稍后自动重试」 |

数值一致性核对（本轮确认，无改动）：商店「当前金币」与各道具「已拥有」都读 `ctx.saveData`，购买后重新 `render()`；结算页「当前金币」读 `ctx.saveData.coins`，`+N 金币` 来自 `finishLevel` 前后差值 `coinsEarned`（并据此区分首通/重玩），均为存档实时值，不是静态文案。

按现状保留（与产品/测试确认）：结算页金币无逐枚到账动画、关卡选择仍为 5×8 固定网格、设置页无清缓存入口。

新增单测 5 条（[persistence.test.ts](tests/persistence.test.ts) 4 条 + [r1-guards.test.ts](tests/r1-guards.test.ts) 1 条静态守卫）：首次抛错重试成功、连续两次抛错不崩、恢复后一次写入成功、重试不重复计次、GameContext 接线与三处提示文案。真机写入失败（存储配额满/切后台）本机无法复现，需在微信开发者工具或真机上打断点/模拟异常手验。

## R4 回归观察项修复

| 编号 | 处理 |
| --- | --- |
| OBS-02 | [SavePersister](core/src/meta/persistence.ts) 增加请求序号 + 串行写入队列：每次 `persist()` 同步打上最新序号，旧请求在重试前发现已被取代就丢弃（`superseded:true`，不写盘）；同一时刻只有队列里的一次写入在进行，最终落盘值一定是最新快照。已发出且正在执行的那一次写入无法中途撤回，但不会再被重试补写打回。 |
| OBS-01 | `spendCoins()` 改为返回 `{ ok, saved }`：`ok`=扣费成立（不足时 false），`saved`=是否落盘。局内金币降级（增益 30）与结算页金币复活（50）都消费 `saved`：写盘失败时扣费仍生效、奖励照发，用「存档保存失败，扣费已保留，稍后自动重试」做非阻断提示；重试只重写同一份扣后快照，不会二次扣费。 |
| OBS-03 | 删除无消费方的 `lastPersistOk`；改用 `pendingSave`（有无未落盘改动，GamePage 进局时补写）与 `takeSaveNotice()`（关键节点写入失败的一次性提示，页面取走即清空）。 |

- 新增单测 3 条：失败重试窗口内另一个写入成功时旧快照被丢弃（`writes = [500, 300]`，不会打回 500）、同帧连续写入只落最新快照（旧请求一次都不写）、扣费快照重试不重复扣（两次写入都是扣后值）。
- 静态守卫同步更新：必须走 `SavePersister`、`lastPersistOk` 不得回流、局内必须消费 `spend.saved` 与 `takeSaveNotice()`。

## R2 缺陷修复对照

| 编号 | 处理 |
| --- | --- |
| D-15 | `StackGame.revive()` 内部维护 `reviveUsed`，每局最多 1 次；重复调用返回 `ok:false` 且不改槽位、不计步数，不依赖 UI 拦截 |
| D-16 | `AdMask` / `ConfirmDialog` / 隐私遮罩统一调用 `blockInput()`（`BlockInputEvents`）拦截穿透；另有静态单测校验三处遮罩均调用，真机验证方式见下 |
| D-17 | 商店购买、局内道具、广告增益统一使用 `ActionLock` 节流，同帧重复点击只生效一次；广告遮罩额外用 `adMaskOpen` 防叠层 |
| 隐私文案 | 已用 `compliance/privacy.json` 替换，13 个分节、paragraph/list/note/table 四种块全部支持，设置页分页渲染 |

**D-16 穿透验证方式**：进入局内 → 点增益广告（或返回按钮/设置页隐私）打开遮罩 → 点击遮罩空白区与下层棋盘/按钮，均无响应；点遮罩内按钮正常响应。静态验证由 `tests/r1-guards.test.ts` 的「D-16 遮罩拦截」用例覆盖；真机（Creator 预览或微信开发者工具）需按上述步骤手验，本机无 Creator 未实测。

## R1 缺陷修复对照

| 编号 | 处理 |
| --- | --- |
| D-01 | 广告播放改为三态：未看完只提示，不扣金币、不执行效果、不占次数 |
| D-02 | 广告位 ID 改读 `configs/ads.json`，缺失时入口置灰 + 金币/道具兜底，不硬编码 mock |
| D-03 | 删除 `ad-reward` 场景与自测页/「模拟播放」入口；广告统一为 `AdMask` 遮罩层；调试开关 `DevFlags.ts` 默认关闭 |
| D-04 | 局内不再有跳转场景的广告入口；离开局内一律二次确认 |
| D-05 | 局内「返回」增加退出确认，取消后状态不变 |
| D-06 | 隐私政策接通 `configs/privacy.json` 可配置页（标题/更新日期/分节），缺失时用内置兜底 |
| D-07 | 商店「移出」文案改为「把数量最多的图案整组移出（2 个）」 |
| D-08 | 失败页槽位上限按当前 7 / 10 动态显示 |
| D-09 | 存档补 `levelProgress` 兼容字段，并同步 `levelStars` / `levelFirstClear` / `adDailyDate` 等必含字段 |
| D-10 | 修正 `completeLevel` 注释，删除未使用的 `blockCount` 参数 |
| D-11 | `verify` 首步先 `npm run sync`；新增 `prebuild`；交付快照带 sync 产物 |
| D-12 | 结算页星级改为三颗星图形，逐颗点亮/未达成描边 |
| D-13 | 启动时调用 `wx.hideShareMenu()` |
| D-14 | 激励视频只认 `isEnded === true`，字段缺失按未看完处理 |

## 后续

- 接入剩余 UI 图集（按钮/卡片/图标/数字/logo）与正式音频；
- 接入微信登录、真实广告位与激励视频回调；
- 在 Creator + 微信开发者工具中完成构建、包体与冷启动实测。
