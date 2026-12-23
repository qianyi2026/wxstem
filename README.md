# wxstem 微信小游戏

Cocos Creator 3.8 + TypeScript 的微信小游戏工程。当前为 **M1 工程骨架**：搭好目录、纯 TS 核心层、平台适配接口、40 关占位数据、关卡校验工具与包体门禁脚本，**不包含完整玩法逻辑**。

## 环境

| 项目 | 版本 / 状态 |
| --- | --- |
| 引擎 | Cocos Creator 3.8.6（`package.json` 中声明） |
| 语言 | TypeScript 5.9（纯 TS 部分严格模式） |
| 本地工具链 | Node.js >= 22.6（使用 Node 原生 TS 类型擦除，无 ts-node/tsx 依赖） |
| 本次开发机 | Node 22.23.4；**Cocos Creator 未安装；微信开发者工具未安装** |

## 快速开始

```bash
npm install        # 安装 devDependencies，并自动执行 npm run sync
npm run typecheck  # 纯 TS 类型检查（core / platform / tools / tests）
npm test           # Node 单测
npm run levels:check  # 40 关占位数据校验
npm run size:gate     # 构建体积门禁（无产物时输出「未验证」）
npm run verify        # 以上全部串起来
```

首次用 Cocos Creator 打开工程：

1. 用 Creator 3.8.6 打开仓库根目录，等待生成 `temp/`、`library/` 与资源 `.meta`；
2. 打开各场景确认可正常加载（M1 场景为手写占位，见「验收结论」）；
3. 在「项目设置 → 构建」中把 8 个场景加入构建列表（`ad-reward` 为弹窗场景，可按需决定是否单独构建）；
4. 构建平台选「微信小游戏」，输出目录 `build/wechatgame`，再执行 `npm run size:gate`。

## 目录结构

```text
wxstem/
├── assets/                  # Cocos Creator 资源根目录
│   ├── scenes/              # 8 个页面场景占位
│   ├── prefabs/             # 预制体（M1 为空）
│   ├── scripts/
│   │   ├── app/             # 场景路由等应用层常量
│   │   ├── pages/           # 8 个页面控制器骨架
│   │   └── generated/       # 由 tools/sync-shared.mjs 生成，已 gitignore
│   └── resources/
│       ├── configs/         # 由 configs/ 同步生成，已 gitignore
│       └── .gitkeep
├── core/                    # 纯 TS 核心层（禁止 cc / wx）
│   └── src/level/           # 关卡类型、几何、随机、生成器、求解器、校验器
├── platform/                # 平台能力适配层
│   └── src/
│       ├── mock/            # Node / 非微信环境实现
│       └── wechat/          # 微信小游戏实现与最小 wx 类型声明
├── configs/
│   ├── schema/              # 关卡 JSON Schema
│   └── levels/              # 40 关占位数据（level-001 ~ level-040）
├── tools/
│   ├── level-checker/       # 关卡生成 / 校验 CLI
│   ├── build-size-gate/     # 构建体积门禁 + budget.json
│   ├── ts/                  # Node 运行 TS 的 resolve 钩子
│   └── sync-shared.mjs      # core/platform/configs → assets 镜像
├── tests/                   # Node 单测（node:test）
├── tsconfig.json            # Cocos Creator / IDE 用（extends temp/tsconfig.cocos.json）
├── tsconfig.node.json       # 纯 TS 类型检查用
└── package.json             # Creator 工程标识 + npm 脚本
```

### 为什么有 `generated/` 镜像

Cocos Creator 只编译 `assets/` 内的脚本，工程外的 `core/`、`platform/` 不能直接被资源库引用。因此：

- `core/`、`platform/`、`configs/` 是**唯一事实来源**；
- `tools/sync-shared.mjs` 把它们镜像到 `assets/scripts/generated/` 与 `assets/resources/configs/`；
- `npm install` 的 `prepare` 会自动同步，也可以手动 `npm run sync`；
- 镜像目录已 gitignore，`npm run sync:check` 可在 CI 中检查镜像是否过期。

### core 层约束

`core/` 只允许标准 TypeScript：

- 禁止 `import 'cc'`、`import 'wx'`，禁止直接访问 `wx` / `window` / `document`；
- 不依赖 Cocos 组件与生命周期，可在 Node 中直接 import；
- 由 [tests/core-boundary.test.ts](tests/core-boundary.test.ts) 扫描源码自动拦截违规。

`platform/` 同理不依赖 `cc`，但允许在微信实现中访问 `wx`。业务脚本（`assets/scripts/pages`）只依赖 `platform` 暴露的 `PlatformAdapter`。

## 关卡数据与校验

### 数据模型（v1）

M1 用「网格寻路」作为占位玩法：从 `start` 出发，每步上下左右移动一格，不能穿过 `walls`，在 `moveLimit` 步内到达 `goal`。字段定义见 [core/src/level/types.ts](core/src/level/types.ts)，JSON Schema 见 [configs/schema/level.schema.json](configs/schema/level.schema.json)。

```json
{
  "schemaVersion": 1,
  "id": "L001",
  "name": "第 1 关",
  "rows": 6,
  "cols": 5,
  "start": 2,
  "goal": 27,
  "walls": [7, 13, 19],
  "moveLimit": 12,
  "seed": 20260102
}
```

单元格索引 = `row * cols + col`。

### 校验思路

1. **逆向生成保证有解**：生成器先随机走一条 `start → goal` 的单调路径，再只在路径之外撒墙；路径始终保留，因此解一定存在。参考解只存在于生成结果中，不写入配置文件。
2. **独立求解器正向重放**：求解器不引用生成器，只读取关卡 JSON 做 BFS，确认最短步数 `<= moveLimit`。
3. **参考解重放**：生成阶段另用 `replayPath()` 逐步校验参考解的连续性、墙体与步数上限，防止生成参数漂移。

```bash
npm run levels:check   # 校验 configs/levels
npm run levels:gen     # 按固定种子重新生成 40 关（会覆盖）
```

CLI 也支持直接指定目录与 JSON 输出：

```bash
node --experimental-strip-types --import ./tools/ts/register.mjs \
  tools/level-checker/cli.ts check --levels configs/levels --json
```

退出码：`0` 全部通过，`1` 存在失败/读取错误/重复 ID。

## 构建与包体门禁

`tools/build-size-gate/check.mjs` 统计构建产物体积，预算配置在 [tools/build-size-gate/budget.json](tools/build-size-gate/budget.json)：

- 主包预算：`2621440` 字节（2.5MB）；
- 自动读取 `game.json` 的 `subpackages`，把分包目录从主包统计中排除；
- **冷启动无法由脚本测量**：不传 `--cold-start-ms` 时明确输出「未验证」，传了才做对比。

```bash
npm run size:gate
node tools/build-size-gate/check.mjs --dir build/wechatgame --require
node tools/build-size-gate/check.mjs --dir build/wechatgame --cold-start-ms 2800
```

退出码：`0` 通过/无产物（默认未验证），`1` 超预算或冷启动超标，`2` 传入 `--require` 但找不到构建产物。

## 平台适配层

`PlatformAdapter` 覆盖 M1 要求的五类能力：

| 能力 | 方法 |
| --- | --- |
| 登录 | `login(): Promise<LoginResult>` |
| 激励视频 | `showRewardedVideo(adUnitId): Promise<RewardedVideoResult>` |
| 本地存档 | `storage.get / set / remove` |
| 分享 | `share(options): Promise<ShareResult>` |
| 系统信息 | `getSystemInfo(): Promise<SystemInfo>` |

`createPlatform()` 检测到全局 `wx` 时使用微信实现，否则回退 `MockPlatform`（内存存档、可配置激励视频结果），便于 Node 单测与非微信环境调试。

## 场景清单

| 场景文件 | 控制器 | 说明 |
| --- | --- | --- |
| `assets/scenes/boot.scene` | `BootPage` | 启动、平台初始化、配置预加载 |
| `assets/scenes/home.scene` | `HomePage` | 首页入口 |
| `assets/scenes/level-select.scene` | `LevelSelectPage` | 关卡选择 |
| `assets/scenes/game.scene` | `GamePage` | 局内 |
| `assets/scenes/result.scene` | `ResultPage` | 结算 |
| `assets/scenes/shop.scene` | `ShopPage` | 金币商店 |
| `assets/scenes/settings.scene` | `SettingsPage` | 设置 |
| `assets/scenes/ad-reward.scene` | `AdRewardPopup` | 广告复活/增益弹窗 |

## M1 验收结论

已实测（本机 Node 22.23.4）：

- `npm run typecheck`：通过（core / platform / tools / tests，严格模式）；
- `npm test`：21 个用例全部通过（生成器自检、参考解重放、求解器可达、异常关卡、40 关配置、core 边界、Mock 平台）；
- `npm run levels:check`：40/40 通过，无加载错误与重复 ID；
- `npm run size:gate`：**未验证**（本机无 Cocos Creator，未生成 `build/wechatgame`），脚本已正确输出「未验证」而非虚构数字。

未验证项（环境缺口）：

- 空工程主包 ≤ 2.5MB：需要 Cocos Creator 3.8 构建微信小游戏后执行门禁；
- 真机冷启动 ≤ 3s：需要微信开发者工具 + 真机实测；
- 8 个 `.scene` 能否在 Creator 中正常打开：场景为 M1 手写 JSON 占位，未在编辑器中验证；若打开异常，用编辑器新建空场景同名覆盖即可，脚本控制器不受影响；
- Creator 构建链路与 `assets/scripts/generated/` 镜像在编辑器内的编译结果。

## 需要业务方提供

- 微信小游戏 **AppID**（当前工程未配置，`project.config.json` 等由 Creator 构建时生成）；
- 激励视频 **广告位 ID**（复活/增益、商店兑换）；
- 分享文案与图片素材、隐私协议文本；
- 如需内购：微信小游戏虚拟支付资质与商品配置。

## M2 待办

- 基于 `core` 关卡数据实现局内玩法与 UI；
- 接入真实关卡内容管线（替换 40 关占位数据）；
- 首页/选关/商店/设置/结算的真实交互与本地存档字段；
- 微信登录换取 openid、激励视频奖励发放；
- 在 Creator + 微信开发者工具中完成构建、包体与冷启动实测。
