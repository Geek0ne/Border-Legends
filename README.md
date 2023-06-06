# **边境传说** -- Border Legends

> **一款基于 Three.js 的 3D 开放世界冒险动作 RPG**
> 技术栈：Three.js + TypeScript + Vite + Rapier.js

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)[![Three.js](https://img.shields.io/badge/Three.js-0.170-000000?logo=three.js&logoColor=white)](https://threejs.org/)[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite)](https://vitejs.dev/)
[![Rapier](https://img.shields.io/badge/Rapier-0.14-FF6B35)](https://rapier.rs/)[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## 项目简介

**边境传说（Border Legends）** 是一款使用纯 Three.js + TypeScript 构建的浏览器端 3D 冒险动作游戏。

游戏包含 **3 个主题关卡**（山地、丛林、城市废墟），玩家扮演冒险者探索开放世界、战斗怪物、收集资源、解锁技能，最终击败关卡 BOSS 推进剧情。

### 为什么用 Vanilla Three.js？

- 不需要 React 生态的声明式组件树，直接控制渲染循环
- 游戏逻辑（状态机、AI、战斗）放在模拟层，渲染层只负责视图
- 避免 React 状态和 Three.js 场景之间的同步复杂度
- 对 GPU 渲染管线和物理模拟有完全控制权
---

## 关卡概览

| 关卡 | 主题 | 核心机制 | BOSS |
|------|------|----------|------|
| **第一关** | Mountain Pass | 基础移动、战斗、探索 | 岩巨人 |
| **第二关** | Emerald Jungle | 攀爬、潜行、毒属性 | 远古树灵 |
| **第三关** | Ruined Metropolis | 平台跳跃、能量核心 | 暗影领主 |

---

## 技术栈

| 层级 | 技术 | 用途 |
|------|------|------|
| 3D 渲染 | Three.js r0.170+ | 场景、相机、渲染管线、光源 |
| 物理引擎 | Rapier.js | 碰撞检测、刚体模拟、怪物 AI 移动 |
| 语言 | TypeScript 5.x | 类型安全、更好的开发体验 |
| 构建工具 | Vite 6.x | 快速 HMR、ESM 原生支持、Tree-shaking |
| UI | DOM 覆盖层 | HUD、菜单、任务面板（比 Canvas 更清晰、可访问性更好） |
| 存档 | IndexedDB + localStorage | 浏览器端持久化存档 |
| 调试 | SpectorJS | GPU 和帧性能分析（可选） |
---

## 项目结构

```
GameApp/
+-- index.html                    # Entry HTML
+-- package.json                  # Project dependencies
+-- tsconfig.json                 # TypeScript config
+-- vite.config.ts                # Vite build config
+-- DESIGN.md                     # Game design document
+-- README.md                     # This file
+-- public/                       # Static assets (TBD)
|   +-- assets/                   # 3D models, textures, audio
+-- src/
|   +-- main.ts                   # Game entry point
|   +-- engine/                   # Engine core layer
|   |   +-- GameEngine.ts         # Game loop scheduling
|   |   +-- Renderer.ts           # Three.js renderer wrapper
|   |   +-- CameraController.ts   # Third-person camera controller
|   |   +-- InputHandler.ts       # Keyboard + mouse input
|   +-- game/                     # Game logic layer
|   |   +-- character/            # Character system
|   |   +-- collision/            # Collision detection
|   |   +-- scenes/               # Scene system
|   +-- types/                    # Type definitions
|   +-- utils/                    # Utilities
|   +-- ui/                       # UI layer
+-- dist/                         # Production build output
```
---

## 快速开始

### 环境要求

- **Node.js** >= 18.0.0
- **npm** >= 9.0.0（推荐用 npm，也可用 yarn/pnpm）

### 安装与运行

```bash
# 1. 克隆项目
git clone <repository-url>
cd GameApp

# 2. 安装依赖
npm install

# 3. 启动开发服务器（热更新）
npm run dev
# -> 浏览器打开 http://localhost:3000

# 4. 生产构建
npm run build
# -> 输出到 dist/ 目录

# 5. 预览构建产物
npm run preview
# -> 本地预览生产版本

# 6. Windows 桌面打包（NSIS 安装包）
npm run build-win
# -> 输出到 release/ 目录：
#    边境传说 Border Legends Setup 0.1.0.exe（安装包）
#    win-unpacked/边境传说 Border Legends.exe（免安装版）
```
### 开发服务器配置

| 配置项 | 值 | 说明 |
|--------|------|------|
| 端口 | 3000 | 可通过 --port 参数修改 |
| 严格模式 | true | 端口不冲突 |
| 自动打开浏览器 | false | 需手动访问 |
| HMR | 开启 | 文件修改自动刷新 |

---

## 操作指南

| 按键 | 功能 |
|------|------|
| **W / A / S / D** | 前后左右移动（角色面向移动方向） |
| **按住左键 / 右键拖动** | 旋转 3D 视角 |
| **滚轮** | 拉近 / 拉远镜头 |
| **双击画布** | 锁定/释放鼠标指针（锁定后移动鼠标转视角） |
| **左键** | 攻击（点击触发；按住拖动只转视角，不挥剑） |
| **E** | 与 NPC 对话 / 采集 |
| **I** | 打开 / 关闭背包（双击消耗品直接使用） |
| **T** | 打开 / 关闭技能树（加点、装备快捷栏） |
| **C** | 打开 / 关闭合成面板 |
| **1-4** | 释放技能 |
| **Shift** | 冲刺 |
| **Ctrl** | 潜行（降低敌人察觉范围） |
| **空格** | 跳跃 / 翻滚 / 攀爬藤蔓 |
| **ESC** | 打开 / 关闭菜单（锁定指针时先释放鼠标） |

### 移动端触控

触屏设备打开游戏后自动显示虚拟按键：

| 控件 | 功能 |
|------|------|
| 左下摇杆 | 移动（角色朝移动方向转身） |
| 屏幕右侧拖动 | 旋转 3D 视角 |
| 右下 ⚔ | 攻击 |
| 右下 E | 对话 / 采集 |
| 右下 ⤒ | 跳跃 |
| 右下 1-4 | 释放快捷栏技能 |

移动端会自动关闭 MSAA、限制渲染像素比、降低阴影分辨率与草叶数量。

---

## 开发阶段

### Phase 1: 基础框架（已完成）

| 子阶段 | 状态 | 内容 |
|--------|------|------|
| 1.1 | DONE | 项目初始化 |
| 1.2 | DONE | 入口 HTML 与开发环境 |
| 1.3 | DONE | 渲染器封装 Renderer.ts |
| 1.4 | DONE | 相机控制器（第三人称跟随） |
| 1.5 | DONE | 输入处理器（键盘 + 鼠标） |
| 1.6 | DONE | 游戏引擎核心 GameEngine.ts |
| 1.7 | DONE | 场景基类 Scene.ts |
| 1.8 | DONE | 默认测试场景（山地环境） |
| 1.9 | DONE | 玩家角色控制器 |
### Phase 2: 角色与战斗（已完成）

- [x] 5 个角色数据定义（属性/技能/武器）
- [x] 角色选择界面
- [x] 玩家实体类（状态机/升级系统）
- [x] 基础攻击系统
- [x] 敌人 AI（巡逻 -> 追击 -> 攻击）
- [ ] Rapier 物理引擎集成（暂用射线地面检测）
- [x] 碰撞检测与伤害响应
- [x] 血条 + 伤害数字显示
- [x] 技能系统框架
- [x] 翻滚/闪避机制

### Phase 3-5: 关卡开发

- [x] Mountain Pass 第一关：山地（任务5个，敌人3种，BOSS: 岩巨人）
- [x] Emerald Jungle 第二关：丛林（场景/4种敌人/5任务/毒属性/攀爬/潜行/合成/BOSS: 远古树灵）
- [x] Ruined Metropolis 第三关：城市废墟（建筑/霓虹/平台跳跃/能量核心/6任务，BOSS: 暗影领主）

### Phase 6: 打磨与发布（进行中）

- [x] 背包 + 合成系统 UI
- [x] 技能树 UI
- [x] 音效 + BGM
- [x] 性能优化（Draw Call、纹理压缩、LOD）
- [x] 移动端适配
- [x] Bug 修复（左键拖动误攻击 / 死亡复活 / 菜单 / 快捷键拦截 / 坡地抽搐跳跃 / 相机穿地）
- [x] Electron 桌面打包（Windows NSIS 安装包 + 免安装版）
---

## 设计文档

详细的**游戏设计文档**包含完整内容：

- 关卡地图设计
- 角色与战斗系统
- 技能树与装备系统
- 经济系统与合成
- NPC 与剧情线
- UI/UX 规范

请查看 [DESIGN.md](./DESIGN.md) 了解完整设计。

---

## 里程碑

| 里程碑 | 阶段 | 预计完成 | 状态 |
|--------|------|----------|------|
| **M1** 基础框架跑通 | Phase 1 | 第 2 天 | DONE |
| **M2** 角色+战斗系统 | Phase 2 | 第 5 天 | DONE |
| **M3** 山地关卡完成 | Phase 3 | 第 8 天 | DONE |
| **M4** 丛林关卡完成 | Phase 4 | 第 11 天 | DONE |
| **M5** 城市关卡完成 | Phase 5 | 第 14 天 | DONE |
| **M6** 打磨发布 | Phase 6 | 第 16 天 | DONE |

**M2 交付摘要**：高细节角色模型（分层护甲/五官/披风/武器）、连击系统（伤害倍率）、
打击反馈（震屏/火花/光环）、六种程序化怪物与波次刷新、五态敌人 AI（巡逻/警戒/追击/攻击/逃跑）、
敌人伤害结算与倒地复活、BGM/环境音/音效统一音频链路、小地图接入主循环。

**M3 交付摘要**：玩法层（GameOrchestrator）已接入引擎主循环——敌人 AI、技能栏、小地图、
战斗反馈、自动存档全部实时运行；山地关卡 5 段主线任务链（抵达营地 → 清剿灰狼 → 采集铁矿 →
肃清骷髅前哨 → 讨伐岩巨人）由「到达地点 / 对话 / 击杀 / 采集 / BOSS」事件驱动，任务面板实时显示进度；
营地斥候/铁匠支持 E 键对话与小地图 NPC 标记，首次任务需向斥候报到后才接续；
岩巨人在任务链推进到讨伐阶段时才刷新，击败后弹出关卡通关面板并结算奖励。

### M3 验证方式

```bash
# 1. 任务链逻辑自动验证（28 项断言：接续/NPC对话/计数/奖励/存档往返）
npm run verify:m3

# 2. 构建校验
npm run build

# 3. 实机验证：启动后选择角色 → 开始冒险
npm run dev
# 出生点附近出现「[E] 与 营地斥候 对话」，对话结束后任务面板切换为「清剿灰狼 (0/3)」
```

---

**M4 交付摘要（已完成）**：新增关卡框架（LevelDefs）与按关卡驱动的任务链/BOSS/NPC/地标，
支持通过 `?level=emerald_jungle` 或通关面板切换到丛林关卡；丛林拥有独立地形调色板、
棕榈/蕨类/发光蘑菇/遗迹石柱植被、绿色雾效、2 处沼泽水洼（进入减速）与瀑布水域；
新增毒蛇/毒蝎/毒蝠/藤甲守卫四种敌人（命中附带持续毒伤）与 BOSS 远古树灵；
5 段丛林任务链（抵达遗迹 → 向守望者报到 → 击杀毒蝎 → 采集月光花 → 击败藤甲守卫 → 讨伐树灵）；
支持藤蔓攀爬（空格攀附/松开下落）与 Ctrl 潜行（敌人察觉范围减半）；
C 键打开合成面板（生命/魔力药水、铁盔），任务存档按关卡隔离。

### M4 验证方式

```bash
# 1. 丛林任务链 + 攀爬/潜行 + 沼泽减速 + 合成逻辑自动验证（44 项断言）
npm run verify:m4

# 2. 实机验证（直接进入丛林关卡）
npm run dev
# 打开 http://localhost:3000/?level=emerald_jungle
# 任务面板应显示「向丛林守望者报到」，靠近守望者按 E 对话后切换为「毒雾中的毒蝎 (0/4)」
# 遗迹附近有 3 处藤蔓岩壁（空格攀爬）、2 处沼泽（减速）、1 处瀑布；按 C 打开合成
```

---

**M5 交付摘要（已完成）**：新增第三关「城市废墟」，包含夜晚紫色雾效、26 座程序化高楼
（窗户灯带与霓虹招牌闪烁）、高架轨道、广场路灯与残骸；新增机械守卫/变异体/幻影三种敌人
与 BOSS 暗影领主（三阶段）；6 段城市任务链（抵达广场 → 与幸存者交谈 → 摧毁机械守卫 →
收集能量核心 → 驱散幻影 → 击败暗影领主）；7 个可站立平台用于平台跳跃，3 个能量核心
固定在平台顶面；关卡链自动从丛林推进到城市，通关面板展示结局文案与统计。

### M5 验证方式

```bash
# 1. 城市任务链逻辑自动验证（32 项断言）
npm run verify:m5

# 2. 实机验证（直接进入城市关卡）
npm run dev
# 打开 http://localhost:3000/?level=ruined_metropolis
# 任务面板应显示「与城市幸存者交谈」，靠近幸存者按 E 对话后切换为「摧毁机械守卫 (0/4)」
```

---

**M6 阶段进展（进行中）**：背包/技能树 UI、性能优化与移动端适配完成。

- 背包（I）：50 格网格、稀有度描边、物品数量角标、右侧详情（描述/属性/价值），
  消耗品支持单击选中后「使用」或双击直接使用，实时结算 HP/MP 并弹出浮动文字；
  面板打开期间冻结移动与攻击，关闭后恢复。
- 技能树（T）：战士/法师双树切换、节点前置连线、技能点（每级 +3）与已用点数展示，
  支持节点升级、前置/满级/点数不足校验；主动技能解锁后可点击 1-4 槽位装备到快捷栏，
  同一技能重复装备时与目标槽位交换；进度和快捷栏通过 localStorage 持久化。
- 交互修复：点击背包/技能树面板不再触发攻击或拖动视角。
- 性能优化：植被/建筑/窗户/残骸按材质与区块合并，敌人与采集物就地合并部件；
  移除每帧全场景 traverse；实测 draw call 山地 186→117、丛林 156→127、城市 125→109。
- 移动端：虚拟摇杆 + 右侧拖拽视角 + 攻击/跳跃/互动/1-4 技能按钮；触屏自动降级
  MSAA、像素比、阴影与草叶数量；HUD 重排避免遮挡。
- 生产构建：`npm run build` + `npm run preview` 冒烟验证通过（桌面端触控层自动隐藏、无控制台异常）。
- Bug 修复：左键拖动只转视角不攻击（点击才攻击）；死亡后回到关卡出生点并清空中毒；
  菜单（ESC）可保存/读取/切换小地图/退出，打开菜单与背包等面板时暂停世界，
  不再被怪物偷袭；F5/Ctrl+R 等系统快捷键不再被游戏拦截。
- 物理与相机修复：下坡增加 0.8 吸附容差，消除起伏地形「下落一帧→弹回」的抽搐式
  自动跳跃；相机 pitch 下限提高到水平线以上，并注入地形高度钳制，镜头不再钻入
  地面（根治拖视角时「地面消失/人物植物悬空」的背面剔除穿模）。
- 相机遮挡检测：从角色胸口向理想镜头位射线，与岩石/建筑/平台的简化 AABB 求交，
  命中时把镜头拉近到遮挡体表面之前（留 0.35m 间隙），拖动视角扫过大物体时不再
  穿进模型内部；遮挡计算带变化检测缓存，静止时零开销。
- 桌面发布：electron-builder 打包 Windows NSIS 安装包（约 124MB）与免安装版，
  asar 内含渲染产物与运行时依赖；免安装版启动烟测通过（窗口标题与页面加载正常）。

### M6 验证方式

```bash
# 1. 技能树进度逻辑自动验证（44 项断言）
npm run verify:m6

# 2. 实机验证
npm run dev
# 打开 http://localhost:3000/?level=mountain_pass&autostart=1
# 按 I 打开背包：使用生命药水应恢复 HP；按 T 打开技能树：升级「力量训练」→ 解锁「旋风斩精通」
# → 在详情里把旋风斩装备到快捷栏 1，关闭后按 1 释放

# 3. 性能 / 移动端烟测
# 加 ?debug=1 后左下角会显示 calls / tris；手机或 DevTools 设备模拟下出现触控按键

# 4. 桌面打包
npm run build-win
# 产物在 release/：安装包 + win-unpacked 免安装版
```

---

## 技术债务与风险

| 风险 | 影响 | 应对策略 |
|------|------|----------|
| GLB 模型资产需外部创建 | 影响视觉效果 | 先用 Three.js 基础几何体做占位 |
| 3 个关卡场景切换加载性能 | 影响流畅度 | 实施资源预加载 + 异步场景切换 |
| Rapier 物理引擎调试 | 影响碰撞手感 | 预留调试时间，使用可视调试器 |
| 移动端触摸控制 | 影响多平台覆盖 | 已实现摇杆/视角/技能触控层，继续完善手势与技能轮盘 |
---

## 下一步

1. 后续版本（v0.2）：被动技能效果接入战斗结算、装备系统与背包联动、更多关卡与敌人
2. macOS / Linux 打包（build-mac / build-linux）
3. GitHub Release 挂载安装包与自动更新通道

---

## 贡献

欢迎提交 Issue 和 Pull Request！

---

## 许可证

MIT License

---

> **文档版本**：v1.6
> **最后更新**：2023-05-28
> **项目状态**：M1–M5 已完成（山地 / 丛林 / 城市三关可玩），下一步 M6 打磨与发布

