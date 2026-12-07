/**
 * 边境传说 - 游戏主控制器
 * 连接所有子系统并驱动游戏循环
 */

import * as THREE from 'three';
import { HUDSystem } from './game/hud/HUDSystem';
import { FloatingTextRenderer } from './game/hud/FloatingTextRenderer';
import { EnemyManager } from './game/enemies/EnemyManager';
import { EnemySpawner, JUNGLE_SPAWN_TABLE, CITY_SPAWN_TABLE } from './game/enemies/EnemyFactory';
import { CollectibleSpawner } from './game/pickup/CollectibleSpawner';
import { BOSS_DEFS } from './data/enemies/EnemyDefs';
import { SkillManager } from './game/skills/SkillManager';
import { SKILL_DATABASE } from './game/skills/SkillDatabase';
import { SkillTreeProgress } from './game/skills/SkillTreeProgress';
import {
  PassiveModifiers, computePassiveModifiers, applyPassiveRegen, furyGenesisProcChance,
} from './game/skills/PassiveEffects';
import { DamageCalculator } from './game/combat/DamageCalculator';
import { aggregateCombatStats, buildEnemyCombatStats } from './game/combat/StatPipeline';
import { SkillTreeUI } from './ui/SkillTreeUI';
import { SkillBarRenderer, SkillBarSlot } from './game/hud/SkillBarRenderer';
import {
  SaveSystem, SaveData, PlayerSaveData, InventorySaveData,
  WorldSaveData, GameSettingsSaveData,
} from './game/save/SaveSystem';
import { QuestManager } from './game/quest/QuestManager';
import { selectQuestSaveForLevel } from './game/save/QuestSaveSelection';
import { CraftingSystem } from './game/crafting/CraftingSystem';
import { CraftingUI } from './ui/CraftingUI';
import { BackpackUI } from './ui/BackpackUI';
import { NPCDef, NPC_MAP } from './data/npcs/NPCDefs';
import {
  getLevelDef, getNextLevelId, setActiveLevelId, LevelDef, LevelId,
} from './data/levels/LevelDefs';
import { PickupSystem } from './game/pickup/PickupSystem';
import { SceneManager } from './game/scenes/SceneManager';
import { InventorySystem } from './systems/InventorySystem';
import { InputManager } from './input/InputManager';
import { AudioSystem } from './systems/AudioSystem';
import { AmbientAudio } from './game/audio/AmbientAudio';
import { CombatFeedback } from './game/effects/CombatFeedback';
import { MinimapRenderer, MinimapEntity } from './game/hud/MinimapRenderer';
import { disposeBatchCache } from './game/environment/BatchUtils';
import { resetLODManager } from './game/environment/LODManager';
import { QuestUpdateEvent, HUDState, FloatingText, CharacterStats } from './types';
import { LootDrop, CombatStats } from './types/combat';
import { isTouchDevice } from './utils';

/** 技能图标映射（与 SkillIcons.ts 保持一致） */
const SKILL_ICON_GLYPHS: Record<string, string> = {
  heal: '💚',
  meteor: '☄️',
  earth: '🌍',
  rage: '😡',
  mana_shield: '🔷',
  sword: '⚔️',
  strike: '💥',
  whirlwind: '🌀',
  shield: '🛡️',
  cry: '📢',
  fireball: '🔥',
  ice: '❄️',
  lightning: '⚡',
  nova: '✨',
};

export class GameOrchestrator {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock: THREE.Clock;
  private animationId: number = 0;

  // 子系统
  private hud: HUDSystem;
  private floatingTextRenderer: FloatingTextRenderer;
  private enemyManager: EnemyManager;
  private enemySpawner: EnemySpawner;
  private collectibles: CollectibleSpawner;
  private skillManager: SkillManager = new SkillManager();
  private skillBar: SkillBarRenderer | null = null;
  private skillBarKeys: string[] = ['power_strike', 'whirlwind_strike', 'shield_bash', 'battle_cry'];
  private saveTimer: number = 0;
  private questManager: QuestManager;
  private pickupSystem: PickupSystem;
  private sceneManager: SceneManager;
  private inventorySystem: InventorySystem;
  private inputManager: InputManager;
  private audioSystem: AudioSystem;
  private ambientAudio: AmbientAudio = new AmbientAudio();
  private combatFeedback: CombatFeedback;
  private minimap: MinimapRenderer | null = null;
  private minimapVisible: boolean = true;
  private canvas2D: HTMLCanvasElement;
  private craftingSystem: CraftingSystem;
  private craftingUI: CraftingUI;
  private backpackUI: BackpackUI;
  private skillTreeProgress: SkillTreeProgress;
  private skillTreeUI: SkillTreeUI;

  // 运行时状态
  private isRunning: boolean = false;
  private isPaused: boolean = false;
  private currentScene: THREE.Scene | null = null;
  /** 玩家位置提供者（由引擎注入，默认退回相机位置） */
  private playerPositionProvider: (() => { x: number; z: number }) | null = null;
  /** 死亡复活回调（由引擎注入，回到关卡出生点） */
  private respawnPlayerHandler: (() => void) | null = null;
  /** 已上报过的地点，避免每帧重复上报 */
  private visitedLocations: Set<string> = new Set();
  /** 任务面板最近一次渲染的版本号（0 = 未渲染） */
  private lastQuestRevision: number = -1;
  /** BOSS 是否已被击败（关卡通关） */
  private bossDefeated: boolean = false;
  /** BOSS 是否已刷新（任务链推进到讨伐阶段时刷新） */
  private bossSpawned: boolean = false;
  /** 是否读到过存档 */
  private loadedSave: boolean = false;
  /** 主动读取存档时跳过关闭前自动保存 */
  private skipSaveOnUnload: boolean = false;

  // NPC 与对话
  private npcs: Array<{ def: NPCDef; mesh: THREE.Group; marker: THREE.Mesh | null }> = [];
  private nearbyNpc: NPCDef | null = null;
  private dialogueState: { npc: NPCDef; line: number } | null = null;
  private lastInteractHint: string = '';
  private heightAt: (x: number, z: number) => number = () => 0;

  // 当前关卡
  private level: LevelDef;
  /** 按关卡隔离的任务存档（切关后各关进度互不覆盖） */
  private savedQuestsByLevel: Record<string, import('./types').QuestSaveEntry[]> = {};
  /** 中毒状态：剩余秒数与每秒伤害 */
  private poisonRemaining: number = 0;
  private poisonDps: number = 0;
  private poisonAccum: number = 0;
  /** 玩家基础属性（角色选择时注入，战斗属性 = 基础 + 装备 + 被动） */
  private playerBaseStats: CharacterStats = {
    maxHp: 150, maxMp: 60, attack: 10, defense: 6, speed: 5, magic: 8,
  };
  /** 狂怒层数（狂怒起源被动，命中叠加，死亡清空） */
  private furyStacks: number = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    canvas2D: HTMLCanvasElement,
    heightAtProvider?: (x: number, z: number) => number,
    levelId: LevelId = 'mountain_pass',
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.clock = new THREE.Clock();
    this.level = getLevelDef(levelId);

    // 初始化子系统
    this.hud = new HUDSystem();
    this.floatingTextRenderer = new FloatingTextRenderer(canvas2D, canvas2D.width, canvas2D.height);
    this.floatingTextRenderer.setCamera(camera);

    this.enemyManager = new EnemyManager(this.hud);
    // 地形高度优先使用场景提供的地形采样（避免射线打到天空/角色）
    this.heightAt = heightAtProvider ?? ((x: number, z: number) => this.sampleGroundY(x, z));
    const heightAt = this.heightAt;
    const spawnTable = this.level.theme === 'jungle'
      ? JUNGLE_SPAWN_TABLE
      : (this.level.theme === 'city' ? CITY_SPAWN_TABLE : undefined);
    this.enemySpawner = new EnemySpawner(this.enemyManager, this.scene, { targetCount: 12, heightAt, spawnTable });
    // 固定采集物：落在对应平台顶面
    const fixedSpawns = this.level.fixedCollectibles.map((f) => {
      const platform = this.level.platforms.find(
        (p) => Math.abs(p.x - f.x) < 0.01 && Math.abs(p.z - f.z) < 0.01,
      );
      return {
        ...f,
        y: this.heightAt(f.x, f.z) + (platform ? platform.height : 0) + 0.15,
      };
    });
    this.collectibles = new CollectibleSpawner(this.scene, {
      count: 18, heightAt, theme: this.level.theme, fixedSpawns,
    });

    // 本关 NPC
    this.spawnLevelNPCs();

    // 技能树进度（localStorage）：恢复已装备的快捷栏与已掌握技能
    this.skillTreeProgress = new SkillTreeProgress();
    this.skillBarKeys = this.skillTreeProgress.getBarSkills(this.skillBarKeys);

    // 技能栏（数字键 1-4 释放）
    this.skillManager.batchRegisterSkills(Object.values(SKILL_DATABASE));
    for (const id of this.skillBarKeys) {
      this.skillManager.learnSkill(id, Math.max(1, this.skillTreeProgress.getSkillLevel(id)));
    }
    for (const id of this.skillTreeProgress.getLearnedSkillIds()) {
      this.skillManager.learnSkill(id, Math.max(1, this.skillTreeProgress.getSkillLevel(id)));
    }
    // 被动技能的冷却 / 消耗修正接入技能管理器
    this.refreshPassiveBindings();
    const skillCanvas = document.createElement('canvas');
    this.skillBar = new SkillBarRenderer(skillCanvas, 384, 72);
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (idx >= 0 && this.skillBarKeys[idx]) this.castSkill(this.skillBarKeys[idx]);
    });

    // 子系统（顺序：背包/任务/拾取 → 读档）
    this.inventorySystem = new InventorySystem(50);
    this.questManager = new QuestManager(this.hud, this.inventorySystem);
    this.pickupSystem = new PickupSystem();
    this.sceneManager = new SceneManager();
    this.inputManager = new InputManager();
    this.audioSystem = new AudioSystem();
    this.combatFeedback = new CombatFeedback(this.scene);

    // 合成系统 + 界面（C 键开关）
    this.craftingSystem = new CraftingSystem(this.inventorySystem);
    this.craftingUI = new CraftingUI(
      this.craftingSystem,
      this.inventorySystem,
      (msg: string) => this.hud.showNotification(msg),
    );
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code === 'KeyC' && !this.dialogueState
        && !this.backpackUI?.isVisible() && !this.skillTreeUI?.isVisible()) {
        this.craftingUI.toggle();
      }
    });

    // 背包界面（I 键 / 菜单入口，消耗品可直接使用，装备可穿戴）
    this.backpackUI = new BackpackUI(this.inventorySystem, {
      notify: (msg: string) => this.hud.showNotification(msg),
      getPlayerLevel: () => this.hud.getState().level,
      onEquipChange: (itemId, equipped) => {
        console.log('[Equipment]', equipped ? '装备' : '卸下', itemId);
      },
      onConsume: (item, healAmount, manaAmount) => {
        const st = this.hud.getState();
        this.hud.updateState({
          hp: Math.min(st.maxHp, st.hp + healAmount),
          mp: Math.min(st.maxMp, st.mp + manaAmount),
        });
        const pos = this.getApproximatePlayerPosition();
        if (pos && healAmount > 0) {
          this.hud.addFloatingText(`+${healAmount}`, pos.x, pos.z, 0x66ff88);
        }
        if (pos && manaAmount > 0) {
          this.hud.addFloatingText(`+${manaAmount} MP`, pos.x, pos.z, 0x66ccff);
        }
        this.audioSystem.playSfx('pickup');
        console.log('[Backpack] 使用物品', item.id);
      },
    });

    // 技能树界面（T 键 / 菜单入口）
    this.skillTreeUI = new SkillTreeUI(this.skillTreeProgress, {
      getPlayerLevel: () => this.hud.getState().level,
      getBarSkills: () => [...this.skillBarKeys],
      notify: (msg: string) => this.hud.showNotification(msg),
      onUpgrade: (node, newLevel) => {
        // 被动 / 技能节点变化都会影响战斗修正，先刷新被动绑定
        this.refreshPassiveBindings();
        if (!node.unlocksSkillId) return;
        const def = SKILL_DATABASE[node.unlocksSkillId];
        if (!def) return;
        this.skillManager.registerSkill(def);
        this.skillManager.learnSkill(def.id, Math.max(1, newLevel));
        this.audioSystem.playSfx('skill');
        console.log('[SkillTree]', def.id, 'Lv.' + Math.max(1, newLevel));
      },
      onEquipSkill: (skillId, slot) => {
        const def = SKILL_DATABASE[skillId];
        if (!def) return;
        if (!this.skillManager.getSkill(skillId)) this.skillManager.registerSkill(def);
        this.skillManager.learnSkill(skillId, Math.max(1, this.skillTreeProgress.getSkillLevel(skillId)));
        // 同一技能已在其它槽位时交换，避免重复占用
        const existing = this.skillBarKeys.indexOf(skillId);
        if (existing >= 0 && existing !== slot) {
          const displaced = this.skillBarKeys[slot];
          this.skillBarKeys[slot] = skillId;
          this.skillBarKeys[existing] = displaced;
          this.skillTreeProgress.setBarSkill(slot, skillId);
          this.skillTreeProgress.setBarSkill(existing, displaced);
        } else {
          this.skillBarKeys[slot] = skillId;
          this.skillTreeProgress.setBarSkill(slot, skillId);
        }
        this.audioSystem.playSfx('menu');
      },
    });

    // 小地图（离屏画布，合入 HUD 叠加层）
    this.canvas2D = canvas2D;
    const minimapCanvas = document.createElement('canvas');
    this.minimap = new MinimapRenderer(minimapCanvas, 180, 180);

    // 连接子系统事件
    this.hud.setOnFloatingTextsUpdate((texts: FloatingText[]) => {
      this.floatingTextRenderer.setTexts(texts);
    });

    this.pickupSystem.setOnPickup((drop: LootDrop) => {
      this.inventorySystem.addItem(drop.itemId);
      this.questManager.reportCollect(drop.itemId);
      this.hud.showNotification('拾取: ' + drop.itemId);
    });

    // 敌人死亡 → 任务击杀进度；BOSS 死亡 → 关卡通关
    this.enemyManager.setOnEnemyDeath((enemy) => {
      this.questManager.reportKill(enemy.def.id);
      if (enemy.def.type === 'boss') {
        this.onBossDefeated(enemy.def.name);
      }
    });

    // 关卡通关面板关闭按钮
    const clearBtn = document.getElementById('btn-level-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => this.dismissLevelClear());
    }

    // 点击对话框推进对话
    const dialoguePanel = document.getElementById('dialogue-panel');
    if (dialoguePanel) {
      dialoguePanel.addEventListener('click', () => this.advanceDialogue());
    }

    // 存档：启动加载 + 关闭前保存（读取存档时跳过，避免覆盖旧档）
    this.restoreGame();
    window.addEventListener('beforeunload', () => {
      if (!this.skipSaveOnUnload) this.persistGame();
    });
    this.setupMenuButtons();

    this.hud.setOnUpdate((state: HUDState) => {
      this.updateHUD(state);
    });
  }

  /**
   * 激活玩法层（由引擎主循环驱动 update/renderOverlay）
   */
  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.clock.start();

    // 没有读档任务时，从当前关卡任务链第一个任务开始
    if (this.questManager.getAllQuests().length === 0) {
      this.questManager.startChain(this.level.questChainIds);
    }

    // 音频：主题 BGM + 环境音（首次用户手势后生效）
    this.audioSystem.playTheme('mountain');
    const engineCtx = (this.audioSystem as unknown as { engine?: { ctx?: AudioContext } }).engine?.ctx;
    if (engineCtx) {
      this.ambientAudio.start(engineCtx);
    } else {
      // 尚未初始化时，首次点击后补启环境音
      const boot = () => {
        this.audioSystem.playTheme('mountain');
        const ctx = (this.audioSystem as unknown as { engine?: { ctx?: AudioContext } }).engine?.ctx;
        if (ctx) this.ambientAudio.start(ctx);
        window.removeEventListener('pointerdown', boot);
      };
      window.addEventListener('pointerdown', boot, { once: true });
    }

    console.log('[GameOrchestrator] 游戏启动');
  }

  /**
   * 停止游戏
   */
  public stop(): void {
    this.isRunning = false;
    this.persistGame();
    this.ambientAudio.stop();
    this.audioSystem.stopBgm();
    console.log('[GameOrchestrator] 游戏停止');
  }

  /** 注入玩家位置（引擎主循环每帧驱动） */
  public setPlayerPositionProvider(provider: () => { x: number; z: number }): void {
    this.playerPositionProvider = provider;
  }

  /** 注入角色基础属性（角色选择后由入口调用） */
  public setPlayerBaseStats(stats: CharacterStats): void {
    this.playerBaseStats = { ...stats };
  }

  /** 当前被动修正（由技能树已解锁被动汇总，随升级实时生效） */
  private getPassiveModifiers(): PassiveModifiers {
    return computePassiveModifiers(this.skillTreeProgress.getUnlockedPassiveLevels());
  }

  /** 被动变化后刷新技能冷却 / MP 消耗修正 */
  private refreshPassiveBindings(): void {
    const mods = this.getPassiveModifiers();
    this.skillManager.setCombatModifiers({
      cooldownReduction: mods.cooldownReduction,
      mpCostReduction: mods.mpCostReduction,
    });
  }

  /**
   * 玩家战斗属性汇总（v0.2 统一管线）：
   * 角色基础属性 → 装备加成 → 被动百分比（含战士之力 / 狂怒动态触发）
   */
  public getPlayerCombatStats(): CombatStats {
    const st = this.hud.getState();
    return aggregateCombatStats({
      base: this.playerBaseStats,
      equipment: this.inventorySystem.getEquipmentBonuses(),
      passives: this.getPassiveModifiers(),
      hpRatio: st.maxHp > 0 ? st.hp / st.maxHp : 1,
      furyStacks: this.furyStacks,
      hp: st.hp,
      mp: st.mp,
      id: 'player',
    });
  }

  /** 同步潜行状态（降低敌人察觉范围） */
  public setPlayerStealth(stealth: boolean): void {
    this.enemyManager.setPlayerStealth(stealth);
  }

  /** 注入死亡复活处理（回到关卡出生点） */
  public setRespawnPlayerHandler(handler: () => void): void {
    this.respawnPlayerHandler = handler;
  }

  /** 玩家倒地：清空负状态并回到出生点 */
  private handlePlayerDeath(): void {
    this.hud.updateState({ hp: this.hud.getState().maxHp });
    this.hud.clearCombo();
    this.poisonRemaining = 0;
    this.poisonDps = 0;
    this.poisonAccum = 0;
    this.furyStacks = 0;
    this.respawnPlayerHandler?.();
    this.hud.showNotification('你被击倒了……已在营地复活');
  }

  /**
   * 由引擎主循环调用的单帧更新
   */
  public update(delta: number): void {
    if (!this.isRunning || this.isPaused) return;
    this.tick(delta);
  }

  /**
   * 单帧更新
   */
  private tick(delta: number): void {
    // 处理输入
    const input = this.inputManager.poll();
    if (input) {
      this.handleInput(input, delta);
    }

    // 背包/技能树/合成/对话/菜单打开时暂停世界，避免翻背包时被怪物击杀
    if (this.isUiPaused()) {
      this.hud.tick(delta);
      return;
    }

    // 每 60 秒自动存档
    this.saveTimer += delta;
    if (this.saveTimer >= 60) {
      this.saveTimer = 0;
      this.persistGame();
    }

    // 更新 HUD
    this.hud.tick(delta);

    const playerPos = this.getApproximatePlayerPosition();

    // 到达本关地标 → 推进探索类任务
    if (playerPos) {
      const landmark = this.level.landmark;
      if (!this.visitedLocations.has(landmark.id)
        && Math.hypot(playerPos.x - landmark.x, playerPos.z - landmark.z) <= landmark.radius) {
        this.visitedLocations.add(landmark.id);
        this.questManager.reportTravel(landmark.id);
      }
    }

    // 任务链推进到本关 BOSS 讨伐阶段时才刷新 BOSS
    if (!this.bossSpawned && this.questManager.getQuest(this.level.bossQuestId)?.isActive) {
      const bossDef = BOSS_DEFS.find((b) => b.id === this.level.bossId);
      if (bossDef) {
        this.bossSpawned = true;
        this.enemySpawner.spawnBoss(bossDef, this.level.bossSpawn.x, this.level.bossSpawn.z);
        this.hud.showNotification(`远处传来震动：${bossDef.name}苏醒了！`);
      }
    }

    // 敌人 AI 行为（巡逻/警戒/追击/攻击/逃跑）
    if (playerPos) {
      this.enemyManager.updateAI(delta, playerPos, true);
      this.updateNPCs(delta, playerPos);
    }
    this.enemyManager.tick(delta);
    this.enemySpawner.tick(delta, playerPos ?? null);

    // 敌人攻击 → 玩家受伤结算（玩家防御减免 + 被动闪避）
    for (const mark of this.enemyManager.consumeAttackMarks()) {
      const st = this.hud.getState();
      const playerStats = this.getPlayerCombatStats();
      const incoming = DamageCalculator.calculateDamage(
        buildEnemyCombatStats({ id: 'enemy_attack', hp: 1, attack: 0, defense: 0 }),
        playerStats, null, mark.amount, 'physical', 'none', true,
        { defender: this.getPassiveModifiers() },
      );
      if (incoming.isDodged) {
        this.hud.addFloatingText('闪避', playerPos?.x ?? 0, playerPos?.z ?? 0, 0xcccccc);
        continue;
      }
      const amount = Math.max(1, Math.round(incoming.damage));
      const newHp = Math.max(0, st.hp - amount);
      this.hud.updateState({ hp: newHp });
      this.hud.addFloatingText(`-${amount}`, playerPos?.x ?? 0, playerPos?.z ?? 0, 0xff4444);
      this.combatFeedback.addShake(0.18, 0.2);
      this.audioSystem.playSfx('hit');

      // 丛林敌人的毒伤
      if (mark.poison > 0) {
        this.poisonRemaining = Math.max(this.poisonRemaining, 6);
        this.poisonDps = Math.max(this.poisonDps, mark.poison);
        this.hud.showNotification('中毒！持续损失生命');
      }

      if (newHp <= 0) {
        this.handlePlayerDeath();
      }
    }

    // 毒伤持续结算（按整点扣血，避免小数显示）
    if (this.poisonRemaining > 0) {
      this.poisonRemaining -= delta;
      this.poisonAccum += this.poisonDps * delta;
      if (this.poisonAccum >= 1) {
        const dmg = Math.floor(this.poisonAccum);
        this.poisonAccum -= dmg;
        const st = this.hud.getState();
        const newHp = Math.max(0, st.hp - dmg);
        this.hud.updateState({ hp: newHp });
        this.hud.addFloatingText(`-${dmg}`, playerPos?.x ?? 0, playerPos?.z ?? 0, 0x7cfc00);
        if (newHp <= 0) {
          this.handlePlayerDeath();
        }
      }
      if (this.poisonRemaining <= 0) {
        this.poisonRemaining = 0;
        this.poisonDps = 0;
        this.poisonAccum = 0;
      }
    }

    // 拾取物/特效
    this.pickupSystem.tick(delta);
    this.collectibles.tick(delta);
    this.combatFeedback.update(delta);
    this.combatFeedback.applyCameraShake(this.camera, delta);

    // 自动拾取
    if (playerPos) {
      this.pickupSystem.checkAutoPickup(playerPos);
    }

    // 检查任务目标
    this.questManager.checkObjectives();

    // 技能冷却 + MP/HP 回复（基础回魔 + 被动生命链接 / 魔力流动）+ 技能栏状态
    this.skillManager.tickCooldowns(delta);
    const hudState = this.hud.getState();
    const regen = applyPassiveRegen(
      { hp: hudState.hp, mp: hudState.mp, maxHp: hudState.maxHp, maxMp: hudState.maxMp },
      this.getPassiveModifiers(), delta,
    );
    const nextMp = Math.min(hudState.maxMp, Math.max(regen.mp, hudState.mp) + delta * 2);
    const nextHp = Math.max(regen.hp, hudState.hp);
    if (nextHp !== hudState.hp || nextMp !== hudState.mp) {
      this.hud.updateState({ hp: nextHp, mp: nextMp });
    }
    if (this.skillBar) {
      const slots: SkillBarSlot[] = this.skillBarKeys.map((id, i) => {
        const skill = this.skillManager.getSkill(id);
        return {
          id,
          icon: SKILL_ICON_GLYPHS[skill?.icon ?? ''] ?? '⚔️',
          keyBind: String(i + 1),
          cooldown: this.skillManager.getCooldownRemaining(id),
          maxCooldown: skill?.cooldown ?? 1,
          isUsable: !!skill && !this.skillManager.isOnCooldown(id),
          isActive: false,
        };
      });
      this.skillBar.setSlots(slots);
      this.skillBar.tickCooldowns(delta);
    }

    // Boss 血条（存活即显示）
    const boss = this.enemyManager.getAliveEnemies().find((e) => e.def.type === 'boss');
    const bossBar = document.getElementById('boss-bar');
    const bossFill = document.getElementById('boss-hp-fill');
    const bossName = document.getElementById('boss-name');
    if (bossBar && bossFill) {
      if (boss) {
        bossBar.classList.remove('hidden');
        bossFill.style.width = Math.max(0, (boss.currentHp / boss.maxHp) * 100) + '%';
        if (bossName) bossName.textContent = boss.def.name;
      } else {
        bossBar.classList.add('hidden');
      }
    }

    // 小地图数据
    if (this.minimap && playerPos) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const angle = Math.atan2(dir.x, dir.z);
      const entities: MinimapEntity[] = [
        { x: playerPos.x, z: playerPos.z, type: 'player' },
        ...this.npcs.map((n) => ({
          x: n.mesh.position.x, z: n.mesh.position.z, type: 'npc' as const,
        })),
        ...this.enemyManager.getEnemiesInRange(playerPos).map((e: any) => ({
          x: e.position.x, z: e.position.z, type: 'enemy' as const,
        })),
      ];
      this.minimap.setEntities(entities);
      this.minimap.setPlayerPosition(playerPos.x, playerPos.z, angle);
    }

    // 任务面板（版本号变化时才重建 DOM）
    this.renderQuestPanel();
  }

  /** 渲染任务面板：标题 + 当前阶段 + 进度 */
  private renderQuestPanel(): void {
    const revision = this.questManager.getRevision();
    if (revision === this.lastQuestRevision) return;
    this.lastQuestRevision = revision;

    const panel = document.getElementById('quest-panel');
    const list = document.getElementById('quest-list');
    if (!panel || !list) return;

    const active = this.questManager.getActiveQuests();
    if (active.length === 0) {
      panel.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    panel.classList.remove('hidden');
    list.innerHTML = active.map((quest) => {
      const stage = quest.stages[quest.stage];
      if (!stage) return '';
      const obj = stage.objective;
      const target = obj.targetCount ?? 1;
      const current = Math.min(obj.currentCount ?? 0, target);
      const countable = obj.type === 'kill' || obj.type === 'collect';
      const progress = countable ? ` <span class="quest-progress">(${current}/${target})</span>` : '';
      return `<div class="quest-list-item">`
        + `<div class="quest-name">${quest.title}</div>`
        + `<div class="quest-stage">${stage.description}${progress}</div>`
        + `</div>`;
    }).join('');
  }

  // ==================== NPC 与对话 ====================

  /** 生成本关 NPC */
  private spawnLevelNPCs(): void {
    for (const npcId of this.level.npcIds) {
      const def = NPC_MAP[npcId];
      if (!def) continue;
      const mesh = this.buildNPCMesh(def);
      const y = this.heightAt(def.position.x, def.position.z);
      mesh.position.set(def.position.x, y, def.position.z);
      this.scene.add(mesh);

      // 头顶任务感叹号（可交互 NPC）
      const markerMat = new THREE.MeshStandardMaterial({
        color: 0xffd740, emissive: 0xffaa00, emissiveIntensity: 1.1, roughness: 0.4,
      });
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), markerMat);
      marker.position.set(0, 2.15, 0);
      mesh.add(marker);

      this.npcs.push({ def, mesh, marker });
    }
    console.log(`[GameOrchestrator] ${this.level.name} NPC 已生成:`, this.npcs.map((n) => n.def.name).join('/'));
  }

  /** 程序化 NPC 模型：长袍 + 头部 + 帽子 + 名牌 */
  private buildNPCMesh(def: NPCDef): THREE.Group {
    const g = new THREE.Group();
    const isSmith = def.id === 'camp_smith';
    const robeColor = isSmith ? 0x6b4a2f : 0x2e5d3a;
    const trimColor = isSmith ? 0x3a2a1c : 0x1f3d27;

    const robe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 1.05, 8),
      new THREE.MeshStandardMaterial({ color: robeColor, roughness: 0.9, flatShading: true })
    );
    robe.position.y = 0.52;
    robe.castShadow = true;
    g.add(robe);

    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.8 })
    );
    belt.position.y = 0.72;
    g.add(belt);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.7 })
    );
    head.position.y = 1.22;
    head.castShadow = true;
    g.add(head);

    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.85, flatShading: true })
    );
    hat.position.y = 1.47;
    hat.castShadow = true;
    g.add(hat);

    // 名牌
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#ffd740';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.name, 128, 32);
    }
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas), transparent: true,
    }));
    sprite.position.set(0, 2.55, 0);
    sprite.scale.set(2.6, 0.65, 1);
    g.add(sprite);

    return g;
  }

  /** 每帧：NPC 待机动画 + 玩家附近可交互 NPC 检测 */
  private updateNPCs(_delta: number, playerPos: { x: number; z: number }): void {
    const time = this.clock.getElapsedTime();
    let nearest: NPCDef | null = null;
    let minDist = 3.6;

    for (const npc of this.npcs) {
      if (npc.marker) {
        npc.marker.position.y = 2.15 + Math.sin(time * 2 + npc.mesh.position.x) * 0.08;
        npc.marker.rotation.y += 0.02;
      }
      const d = Math.hypot(
        npc.mesh.position.x - playerPos.x,
        npc.mesh.position.z - playerPos.z
      );
      if (d < minDist) {
        minDist = d;
        nearest = npc.def;
      }
    }

    this.nearbyNpc = nearest;
    if (this.dialogueState) {
      this.setInteractHint('');
    } else {
      this.setInteractHint(nearest ? `[E] 与 ${nearest.name} 对话` : '');
    }
  }

  private setInteractHint(text: string): void {
    if (text === this.lastInteractHint) return;
    this.lastInteractHint = text;
    const el = document.getElementById('interact-hint');
    if (!el) return;
    if (text) {
      el.textContent = text;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  /** 打开 NPC 对话 */
  private openDialogue(npc: NPCDef): void {
    this.dialogueState = { npc, line: 0 };
    this.renderDialogue();
    this.setInteractHint('');
    this.audioSystem.playSfx('menu');
  }

  /** 推进到下一句；最后一句后结束对话并上报 TALK 任务事件 */
  private advanceDialogue(): void {
    if (!this.dialogueState) return;
    const { npc, line } = this.dialogueState;
    if (line + 1 < npc.dialogue.length) {
      this.dialogueState.line = line + 1;
      this.renderDialogue();
      return;
    }
    this.closeDialogue();
  }

  private closeDialogue(): void {
    if (!this.dialogueState) return;
    const npc = this.dialogueState.npc;
    this.dialogueState = null;
    const panel = document.getElementById('dialogue-panel');
    if (panel) panel.classList.add('hidden');
    this.questManager.reportTalk(npc.id);
  }

  private renderDialogue(): void {
    const state = this.dialogueState;
    const panel = document.getElementById('dialogue-panel');
    const nameEl = document.getElementById('dialogue-name');
    const textEl = document.getElementById('dialogue-text');
    const hintEl = panel?.querySelector('.dialogue-hint') as HTMLElement | null;
    if (!state || !panel) return;
    if (nameEl) nameEl.textContent = state.npc.name;
    if (textEl) textEl.textContent = state.npc.dialogue[state.line] ?? '';
    if (hintEl) {
      hintEl.textContent = state.line + 1 < state.npc.dialogue.length ? '[E] 继续' : '[E] 结束对话';
    }
    panel.classList.remove('hidden');
  }

  /**
   * 2D 叠加层渲染（浮动文字 / 小地图 / 技能栏）
   * 由引擎在主场景渲染后调用
   */
  public renderOverlay(): void {
    if (!this.isRunning) return;
    // 浮动文字层（内部会清空整张 2D 画布）
    this.floatingTextRenderer.render();
    const ctx2d = this.canvas2D.getContext('2d');
    if (!ctx2d) return;
    // 移动端屏幕空间有限，小地图与键位技能栏让位给触控按钮
    if (!isTouchDevice()) {
      // 小地图叠加到 HUD 左下角
      if (this.minimap && this.minimapVisible) {
        ctx2d.drawImage(this.minimap.getCanvas(), 16, this.canvas2D.height - 196);
      }
      // 技能栏叠加到 HUD 底部居中
      if (this.skillBar) {
        ctx2d.drawImage(
          this.skillBar.getCanvas(),
          (this.canvas2D.width - 384) / 2,
          this.canvas2D.height - 88
        );
      }
    }
  }

  /** 窗口尺寸变化时同步 2D 叠加层 */
  public resizeOverlay(width: number, height: number): void {
    this.floatingTextRenderer.setSize(width, height);
  }

  /** 存档：打包玩家/背包/世界状态写入 localStorage */
  private persistGame(): void {
    const st = this.hud.getState();
    const combatStats = this.getPlayerCombatStats();
    const playerPos = this.getApproximatePlayerPosition() ?? { x: 0, z: 0 };
    const pos = { x: playerPos.x, y: this.camera.position.y, z: playerPos.z };
    const player: PlayerSaveData = {
      id: 'player_1',
      name: '冒险者',
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      level: st.level,
      hp: st.hp, maxHp: st.maxHp,
      mp: st.mp, maxMp: st.maxMp,
      xp: st.xp, xpToNextLevel: st.xpToNext,
      // 战斗属性走统一汇总管线（基础 + 装备 + 被动）
      stats: {
        attack: combatStats.attack, magic: combatStats.magic,
        defense: combatStats.defense, magicDefense: combatStats.magicDefense,
        speed: combatStats.speed, dodgeRate: combatStats.dodgeRate,
        critRate: combatStats.critRate, critDamage: combatStats.critDamage,
      },
      skills: [...this.skillBarKeys],
      currentScene: 'mountain_pass',
      scenePosition: { x: pos.x, y: pos.y, z: pos.z },
    };
    const inventory: InventorySaveData[] = this.inventorySystem.getAllItems().map((slot: any, i: number) => ({
      itemId: slot.itemId,
      instanceId: `${slot.itemId}_${i}`,
      quantity: slot.quantity ?? 1,
      level: 1,
      durability: undefined,
      enchantment: 0,
    }));
    this.savedQuestsByLevel[this.level.id] = this.questManager.saveState();
    const world: WorldSaveData = {
      enemiesDefeated: [],
      questProgress: {},
      collectiblesCollected: [],
      unlockedAreas: [this.level.id],
      worldEventTriggers: {},
      quests: this.questManager.saveState(),
      questsByLevel: this.savedQuestsByLevel,
      currentLevel: this.level.id,
    };
    const settings: GameSettingsSaveData = {
      volume: 0.8, mouseSensitivity: 1, showHealthBar: true, showManaBar: true,
      showMiniMap: true, showQuestLog: true, cameraDistance: 8, cameraPitch: 0.35,
    };
    const data = SaveSystem.createSaveData(
      player, inventory, this.inventorySystem.saveEquipmentState(), st.gold, world, settings,
    );
    SaveSystem.saveGame(data);
  }

  /** 读档：恢复玩家属性、背包与任务进度 */
  private restoreGame(): void {
    const data: SaveData | null = SaveSystem.loadGame();
    if (!data) return;
    this.loadedSave = true;
    const p = data.player;
    this.hud.updateState({
      hp: p.hp, maxHp: p.maxHp, mp: p.mp, maxMp: p.maxMp,
      xp: p.xp, xpToNext: p.xpToNextLevel, level: p.level, gold: data.gold,
    });

    // 背包 + 装备栏（装备中的物品不占背包格子，需分别恢复）
    for (const item of data.inventory ?? []) {
      this.inventorySystem.addItem(item.itemId, item.quantity ?? 1);
    }
    this.inventorySystem.loadEquipmentState(data.equipment);

    // 任务链进度（按关卡隔离；旧存档仅在关卡匹配时复用）
    this.savedQuestsByLevel = { ...(data.worldState?.questsByLevel ?? {}) };
    const savedQuests = selectQuestSaveForLevel(
      this.savedQuestsByLevel,
      this.level.id,
      data.worldState?.quests,
    );
    if (savedQuests && savedQuests.length > 0) {
      this.questManager.restore(savedQuests, this.level.questChainIds);
    }

    this.hud.showNotification('存档已加载：' + p.name + ' Lv.' + p.level);
  }

  /** 释放技能：消耗 MP，对范围内的敌人造成伤害 */
  private castSkill(skillId: string): void {
    const playerPos = this.getApproximatePlayerPosition();
    if (!playerPos) return;
    const st = this.hud.getState();
    const skill = this.skillManager.getSkill(skillId);
    if (!skill) return;
    const paid = this.skillManager.useSkill(skillId, st.mp, st.maxMp);
    if (paid === null) return;

    this.hud.updateState({ mp: Math.max(0, st.mp - paid) });
    this.audioSystem.playSfx('skill');
    this.hud.addFloatingText(skill.name, playerPos.x, playerPos.z, 0x66ccff);

    const radius = skill.areaOfEffect > 0 ? skill.areaOfEffect : 6;
    const playerStats = this.getPlayerCombatStats();
    const passiveMods = this.getPassiveModifiers();
    for (const enemy of this.enemyManager.getEnemiesInRange(playerPos)) {
      const d = Math.hypot(enemy.position.x - playerPos.x, enemy.position.z - playerPos.z);
      if (d > radius) continue;
      // 技能伤害走统一结算：技能基础 + 属性缩放 → 元素/被动加成 → 防御减免
      const enemyStats = buildEnemyCombatStats({
        id: enemy.def.id, hp: enemy.currentHp, maxHp: enemy.maxHp,
        attack: enemy.def.attack, defense: enemy.def.defense, speed: enemy.def.speed,
      });
      const calc = DamageCalculator.calculateDamage(
        playerStats, enemyStats, skill, 0,
        skill.damage.type, skill.damage.element, false,
        { attacker: passiveMods },
      );
      const damage = Math.max(1, Math.round(calc.damage));
      const killed = this.enemyManager.applyDamage(enemy, damage, this.hud);
      this.hud.addFloatingText(String(damage), enemy.position.x, enemy.position.z, 0x66ccff);
      this.combatFeedback.hit(
        new THREE.Vector3(enemy.position.x, 1.1, enemy.position.z), killed ? 1.4 : 0.9
      );
    }
  }

  /**
   * 处理输入事件
   */
  private handleInput(input: any, delta: number): void {
    // 对话中：E 推进/结束，Esc 关闭，屏蔽其它操作
    if (this.dialogueState) {
      if (input.interact) {
        this.advanceDialogue();
      } else if (input.menu) {
        this.closeDialogue();
      }
      return;
    }

    // 菜单打开时：Esc / P 关闭，其余输入屏蔽
    if (this.isMenuOpen()) {
      if (input.menu) this.toggleMenu();
      return;
    }

    // 背包面板打开时：I / Esc 关闭，其余输入屏蔽（避免边看背包边挥剑）
    if (this.backpackUI.isVisible()) {
      if (input.inventory || input.menu) this.backpackUI.hide();
      return;
    }

    // 技能树打开时：T / Esc 关闭，其余输入屏蔽
    if (this.skillTreeUI.isVisible()) {
      if (input.skillTree || input.menu) this.skillTreeUI.hide();
      return;
    }

    // 合成面板打开时屏蔽战斗/交互，Esc 可关闭
    if (this.craftingUI.isVisible()) {
      if (input.menu) this.craftingUI.hide();
      return;
    }

    if (input.skillTree) {
      this.skillTreeUI.toggle();
      this.audioSystem.playSfx('menu');
      return;
    }

    if (input.attack) {
      this.performAttack();
    }
    if (input.interact) {
      this.attemptInteract();
    }
    if (input.inventory) {
      this.toggleInventory();
    }
    if (input.map) {
      this.toggleMap();
    }
    if (input.menu) {
      this.toggleMenu();
    }
  }

  /**
   * 攻击逻辑
   */
  private performAttack(): void {
    const playerPos = this.getApproximatePlayerPosition();
    if (!playerPos) return;

    this.audioSystem.playSfx('attack');
    // 战斗属性 = 基础 + 装备 + 被动（v0.2 统一管线），伤害走 DamageCalculator 结算
    const playerStats = this.getPlayerCombatStats();
    const passiveMods = this.getPassiveModifiers();
    const enemiesInRange = this.enemyManager.getEnemiesInRange(playerPos);
    let hitAny = false;
    for (const enemy of enemiesInRange) {
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist <= 5) {
        // 连击伤害倍率（每次命中 +4%，上限 +100%）
        const multiplier = this.hud.registerHit();
        const enemyStats = buildEnemyCombatStats({
          id: enemy.def.id, hp: enemy.currentHp, maxHp: enemy.maxHp,
          attack: enemy.def.attack, defense: enemy.def.defense, speed: enemy.def.speed,
        });
        const calc = DamageCalculator.calculateDamage(
          playerStats, enemyStats, null, 0, 'physical', 'none', true,
          { attacker: passiveMods },
        );
        if (calc.isDodged) {
          this.hud.addFloatingText('闪避', playerPos.x + dx, playerPos.z + dz, 0xcccccc);
          continue;
        }
        const damage = Math.max(1, Math.round(calc.damage * multiplier));
        const killed = this.enemyManager.applyDamage(enemy, damage, this.hud);
        this.hud.addFloatingText(
          (calc.isCrit ? '💥' : '') + damage, playerPos.x + dx, playerPos.z + dz, 0xffdd44,
        );
        hitAny = true;

        // 狂怒起源：命中后按概率叠加狂怒层数，攻击力加成进入属性汇总
        this.rollFuryStack(passiveMods);

        // 里程碑连击提示
        const combo = this.hud.getCombo();
        if (combo > 1 && combo % 5 === 0) {
          this.hud.addFloatingText(`连击 x${combo}`, playerPos.x, playerPos.z, 0xff8833);
        }

        // 打击反馈：火花 + 斩击光环 + 震屏 + 命中音效
        const hitPoint = new THREE.Vector3(
          playerPos.x + dx * 0.7, 1.1, playerPos.z + dz * 0.7
        );
        this.combatFeedback.hit(hitPoint, killed ? 1.5 : 1);
        this.audioSystem.playSfx(killed ? 'death' : 'hit');

        if (killed) {
          // 获得经验（快速学习 / 幸运发现加成生效）
          const mods = this.getPassiveModifiers();
          this.hud.addXP((enemy.def.hp / 10) * (1 + mods.xpBonus / 100));
          this.hud.addGold(Math.floor((enemy.def.hp / 20) * (1 + mods.goldBonus / 100)));
          this.hud.showNotification('消灭 ' + enemy.def.name);

          // 生成掉落物
          this.generateLoot(enemy);
        }
      }
    }
    if (hitAny) {
      this.hud.setCombatState(true);
    }
  }

  /** 狂怒起源：命中后按概率叠加狂怒层数（每层提供攻击加成，进入属性汇总） */
  private rollFuryStack(mods: PassiveModifiers): void {
    if (mods.furyGenesisLevel < 1 || this.furyStacks >= 5) return;
    if (Math.random() * 100 < furyGenesisProcChance(mods.furyGenesisLevel)) {
      this.furyStacks++;
      const pos = this.getApproximatePlayerPosition();
      if (pos) this.hud.addFloatingText(`狂怒 +1`, pos.x, pos.z, 0xff8833);
    }
  }

  /**
   * 生成掉落物
   */
  private generateLoot(enemy: any): void {
    if (!enemy.def.drops || !enemy.def.drops.items) return;
    for (const drop of enemy.def.drops.items) {
      if (Math.random() < drop.chance) {
        const loot: LootDrop = {
          itemId: drop.itemId,
          itemName: drop.itemId,
          quantity: 1,
          rarity: 'common',
          quality: 'common',
          droppedAt: { x: enemy.position.x, z: enemy.position.z },
          timestamp: Date.now(),
        };
        this.pickupSystem.createPickup(loot, this.scene);
      }
    }
  }

  /**
   * 交互逻辑
   */
  private attemptInteract(): void {
    const playerPos = this.getApproximatePlayerPosition();
    if (!playerPos) return;

    // NPC 优先：靠近时按 E 打开对话
    if (this.nearbyNpc) {
      this.openDialogue(this.nearbyNpc);
      return;
    }

    // 采集
    const collectible = this.collectibles.findNearby(playerPos, 3.2);
    if (collectible) {
      this.collectibles.gather(collectible);
      this.inventorySystem.addItem(collectible.itemId);
      this.questManager.reportCollect(collectible.itemId);
      this.hud.addFloatingText('+' + collectible.name, playerPos.x, playerPos.z, 0x66ff99);
      this.audioSystem.playSfx('pickup');
      this.hud.showNotification('采集: ' + collectible.name);
      return;
    }

    // 检查附近的敌人
    const enemiesInRange = this.enemyManager.getEnemiesInRange(playerPos);
    for (const enemy of enemiesInRange) {
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      if (Math.sqrt(dx * dx + dz * dz) <= 3) {
        this.hud.showNotification('与 ' + enemy.def.name + ' 交互');
        return;
      }
    }
  }

  /**
   * 获取玩家位置（优先使用引擎注入的真实角色位置）
   */
  private getApproximatePlayerPosition(): { x: number; z: number } | null {
    if (this.playerPositionProvider) {
      return this.playerPositionProvider();
    }
    // 退化方案：从相机位置推断
    const pos = this.camera.position;
    return { x: pos.x, z: pos.z };
  }

  /** BOSS 被击败：发奖励 + 弹出关卡通关面板 */
  private onBossDefeated(bossName: string): void {
    if (this.bossDefeated) return;
    this.bossDefeated = true;
    if (this.dialogueState) this.closeDialogue();

    this.hud.addXP(300);
    this.hud.addGold(200);
    this.hud.showNotification(`${bossName} 已击败！${this.level.clearTitle}`);
    this.audioSystem.playSfx('death');
    this.combatFeedback.addShake(0.5, 0.5);
    this.persistGame();

    const nextLevel = getNextLevelId(this.level.id);
    const titleEl = document.getElementById('level-clear-title');
    const subtitleEl = document.getElementById('level-clear-subtitle');
    const descEl = document.getElementById('level-clear-desc');
    const btnEl = document.getElementById('btn-level-clear');
    const stats = document.getElementById('level-clear-stats');
    const st = this.hud.getState();
    if (titleEl) titleEl.textContent = `🏆 ${this.level.clearTitle}`;
    if (subtitleEl) subtitleEl.textContent = this.level.name;
    if (descEl) descEl.textContent = this.level.clearDesc;
    if (btnEl) btnEl.textContent = nextLevel ? `前往${getLevelDef(nextLevel).name} →` : '继续探索';
    if (stats) {
      stats.innerHTML =
        `<div>等级 <span>Lv.${st.level}</span></div>`
        + `<div>金币 <span>${st.gold}</span></div>`
        + `<div>完成任务 <span>${this.questManager.getCompletedCount()} / ${this.level.questChainIds.length}</span></div>`;
    }
    const overlay = document.getElementById('level-clear');
    if (overlay) {
      overlay.classList.remove('hidden');
    }
    this.isPaused = true;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  /** 关闭通关面板；若还有下一关则带过渡切换到下一关 */
  private dismissLevelClear(): void {
    const overlay = document.getElementById('level-clear');
    const nextLevel = getNextLevelId(this.level.id);
    if (nextLevel) {
      setActiveLevelId(nextLevel);
      // 关卡切换：释放合批缓存几何体与 LOD 注册（避免跨关卡内存滞留）
      disposeBatchCache();
      resetLODManager();
      const fade = document.getElementById('level-fade');
      if (fade) fade.classList.add('active');
      window.setTimeout(() => {
        window.location.assign(`${window.location.pathname}?level=${nextLevel}`);
      }, 420);
      return;
    }
    if (overlay) overlay.classList.add('hidden');
    this.isPaused = false;
  }

  /** 射线采样地表高度（怪物/采集物贴地放置） */
  private sampleGroundY(x: number, z: number): number {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0), 0.1, 120
    );
    const hits = ray.intersectObjects(this.scene.children, true);
    return hits.length > 0 ? hits[0].point.y : 0;
  }

  /**
   * 更新 HUD DOM 元素
   */
  private updateHUD(state: HUDState): void {
    // HP 条
    const hpBar = document.getElementById('hp-fill') as HTMLElement;
    if (hpBar) hpBar.style.width = (state.hp / state.maxHp * 100) + '%';
    const hpText = document.getElementById('hp-text') as HTMLElement;
    if (hpText) hpText.textContent = state.hp + '/' + state.maxHp;

    // MP 条
    const mpBar = document.getElementById('mp-fill') as HTMLElement;
    if (mpBar) mpBar.style.width = (state.mp / state.maxMp * 100) + '%';
    const mpText = document.getElementById('mp-text') as HTMLElement;
    if (mpText) mpText.textContent = state.mp + '/' + state.maxMp;

    // 等级
    const levelText = document.getElementById('level-text') as HTMLElement;
    if (levelText) levelText.textContent = 'Lv.' + state.level;

    // 经验条
    const xpBar = document.getElementById('xp-bar-fill') as HTMLElement;
    if (xpBar) xpBar.style.width = (state.xp / state.xpToNext * 100) + '%';

    // 金币
    const goldText = document.getElementById('gold-text') as HTMLElement;
    if (goldText) goldText.textContent = '金币: ' + state.gold;

    // 战斗状态
    const statusBars = document.getElementById('status-bars') as HTMLElement;
    if (statusBars) {
      statusBars.style.borderColor = state.isCombat ? '#e74c3c' : 'transparent';
    }
  }

  /**
   * 切换背包
   */
  private toggleInventory(): void {
    this.backpackUI.toggle();
    if (this.backpackUI.isVisible()) {
      this.audioSystem.playSfx('menu');
    }
  }

  /** 背包 / 技能树 / 合成 / 对话 / 菜单是否暂停世界 */
  private isUiPaused(): boolean {
    return this.backpackUI.isVisible()
      || this.skillTreeUI.isVisible()
      || this.craftingUI.isVisible()
      || this.isMenuOpen()
      || !!this.dialogueState;
  }

  /**
   * 切换小地图（Canvas 叠加层）
   */
  private toggleMap(): void {
    this.minimapVisible = !this.minimapVisible;
    this.hud.showNotification(this.minimapVisible ? '小地图已显示' : '小地图已隐藏');
  }

  private isMenuOpen(): boolean {
    const menu = document.getElementById('menu-overlay');
    return !!menu && !menu.classList.contains('hidden');
  }

  private hideMenu(): void {
    document.getElementById('menu-overlay')?.classList.add('hidden');
  }

  /**
   * 切换菜单
   */
  private toggleMenu(): void {
    const menu = document.getElementById('menu-overlay');
    if (!menu) return;
    if (menu.classList.contains('hidden')) {
      if (document.pointerLockElement) document.exitPointerLock();
      menu.classList.remove('hidden');
    } else {
      menu.classList.add('hidden');
    }
    this.audioSystem.playSfx('menu');
  }

  /** 菜单按钮：地图 / 保存 / 读取 / 退出 */
  private setupMenuButtons(): void {
    document.getElementById('btn-map')?.addEventListener('click', () => {
      this.toggleMap();
      this.hideMenu();
    });
    document.getElementById('btn-save')?.addEventListener('click', () => {
      this.persistGame();
      this.hud.showNotification('游戏已保存');
      this.hideMenu();
    });
    document.getElementById('btn-load')?.addEventListener('click', () => {
      this.skipSaveOnUnload = true;
      this.hud.showNotification('正在读取存档…');
      window.setTimeout(() => window.location.reload(), 200);
    });
    document.getElementById('btn-quit')?.addEventListener('click', () => {
      window.location.assign(window.location.pathname);
    });
  }

  // 快捷访问方法
  public getHUD(): HUDSystem { return this.hud; }
  public getEnemyManager(): EnemyManager { return this.enemyManager; }
  public getQuestManager(): QuestManager { return this.questManager; }
  public getPickupSystem(): PickupSystem { return this.pickupSystem; }
  public getSceneManager(): SceneManager { return this.sceneManager; }
  public getInventorySystem(): InventorySystem { return this.inventorySystem; }
  public getSkillBarSkillIds(): string[] { return [...this.skillBarKeys]; }
  /** 触屏攻击按钮触发一次攻击结算 */
  public triggerAttack(): void { this.performAttack(); }
  /** 触屏技能槽（0-3）释放对应技能 */
  public castSkillBySlot(slot: number): void {
    const id = this.skillBarKeys[slot];
    if (id) this.castSkill(id);
  }
  public getInputManager(): InputManager { return this.inputManager; }
  public getAudioSystem(): AudioSystem { return this.audioSystem; }
  public setPaused(p: boolean): void { this.isPaused = p; }
  public isGameRunning(): boolean { return this.isRunning; }
  public hasSaveData(): boolean { return this.loadedSave; }
}
