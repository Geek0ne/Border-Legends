/**
 * M4 翡翠丛林 · 任务链逻辑自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 丛林任务链顺序接续（5 个任务）
 * 2. 事件驱动进度：到达遗迹 / 与守望者对话 / 击杀 / 采集 / BOSS
 * 3. 非本关事件不推进度
 * 4. 奖励结算与中途存档往返
 *
 * 运行：npm run verify:m4
 */

import { QuestManager } from '../src/game/quest/QuestManager';
import { JUNGLE_QUEST_CHAIN_IDS } from '../src/data/quests/QuestDefs';
import { selectQuestSaveForLevel } from '../src/game/save/QuestSaveSelection';
import { PlayerController } from '../src/game/character/PlayerController';
import { CraftingSystem } from '../src/game/crafting/CraftingSystem';
import { InventorySystem } from '../src/systems/InventorySystem';
import * as THREE from 'three';
import type { InputState } from '../src/types';
import type { HUDSystem } from '../src/game/hud/HUDSystem';

let failures = 0;
let checks = 0;

function check(name: string, cond: boolean, detail = ''): void {
  checks++;
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name}${detail ? ' -> ' + detail : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n[${title}]`);
}

let xp = 0;
let gold = 0;
const bag: Array<{ itemId: string; quantity: number }> = [];
const hud = {
  showNotification: () => undefined,
  addXP: (amount: number) => { xp += amount; },
  addGold: (amount: number) => { gold += amount; },
  setActiveQuests: () => undefined,
} as unknown as HUDSystem;
const inventory = {
  addItem: (itemId: string, quantity = 1) => {
    const slot = bag.find((s) => s.itemId === itemId);
    if (slot) slot.quantity += quantity;
    else bag.push({ itemId, quantity });
    return true;
  },
  hasItem: (itemId: string) => bag.some((s) => s.itemId === itemId),
} as unknown as InventorySystem;

const manager = new QuestManager(hud, inventory);
const activeIds = () => manager.getActiveQuests().map((q) => q.id);

// ===== 1. 任务链接续 =====
section('任务链接续');
manager.startChain(JUNGLE_QUEST_CHAIN_IDS);
check('启动后只激活 jg_arrive', activeIds().join(',') === 'jg_arrive', activeIds().join(','));
check('丛林任务链共 5 个任务', JUNGLE_QUEST_CHAIN_IDS.length === 5, String(JUNGLE_QUEST_CHAIN_IDS.length));

// ===== 2. 到达遗迹 + 对话 =====
section('到达遗迹 / NPC 对话');
check('非本关地点不推进度', manager.reportTravel('mountain_camp') === 0);
check('到达遗迹营地推进 1 个任务', manager.reportTravel('jungle_ruins') === 1);
check('进入「向丛林守望者报到」阶段', manager.getQuest('jg_arrive')!.stage === 1, String(manager.getQuest('jg_arrive')!.stage));
check('未对话前任务链不接续', activeIds().join(',') === 'jg_arrive', activeIds().join(','));
check('与错误 NPC 对话不推进度', manager.reportTalk('camp_scout') === 0);
check('与守望者对话完成 jg_arrive', manager.reportTalk('jungle_warden') === 1 && manager.getQuest('jg_arrive')!.isCompleted);
check('随后激活 jg_scorpions', activeIds().join(',') === 'jg_scorpions', activeIds().join(','));

// ===== 3. 击杀毒蝎 =====
section('击杀计数（毒蝎）');
check('山地怪物不推进丛林任务', manager.reportKill('wolf') === 0);
manager.reportKill('jungle_scorpion');
manager.reportKill('jungle_scorpion');
check('毒蝎进度 2/4', manager.getQuest('jg_scorpions')!.stages[0].objective.currentCount === 2);
manager.reportKill('jungle_scorpion');
manager.reportKill('jungle_scorpion');
check('击杀 4 只毒蝎后完成 jg_scorpions', manager.getQuest('jg_scorpions')!.isCompleted);
check('随后激活 jg_moonflower', activeIds().join(',') === 'jg_moonflower', activeIds().join(','));

// ===== 4. 采集月光花 =====
section('采集月光花');
manager.reportCollect('iron_ore');
check('非目标材料不推进度', manager.getQuest('jg_moonflower')!.stages[0].objective.currentCount === 0);
manager.reportCollect('moonflower');
manager.reportCollect('moonflower');
manager.reportCollect('moonflower');
check('采集 3 朵月光花完成 jg_moonflower', manager.getQuest('jg_moonflower')!.isCompleted);
check('随后激活 jg_guard', activeIds().join(',') === 'jg_guard', activeIds().join(','));

// ===== 5. 精英与 BOSS =====
section('精英 / BOSS');
manager.reportKill('jungle_guard');
check('击败藤甲守卫完成 jg_guard', manager.getQuest('jg_guard')!.isCompleted);
check('随后激活 jg_treant', activeIds().join(',') === 'jg_treant', activeIds().join(','));
check('与岩巨人无关（岩巨人击杀不推进树灵任务）', manager.reportKill('rock_giant') === 0);
manager.reportKill('ancient_treant');
check('击败远古树灵完成 jg_treant', manager.getQuest('jg_treant')!.isCompleted);
check('丛林任务链全部完成（5/5）', manager.getCompletedCount() === 5, String(manager.getCompletedCount()));
check('无剩余激活任务', activeIds().length === 0, activeIds().join(','));
check('累计经验 1540', xp === 1540, String(xp));
check('累计金币 750', gold === 750, String(gold));
check('发放奖励（large_health_potion/rare_gem）',
  ['large_health_potion', 'rare_gem'].every((id) => bag.some((s) => s.itemId === id)),
  bag.map((s) => s.itemId).join(','));

// ===== 6. 存档往返 =====
section('存档往返');
const saved = manager.saveState();
const restored = new QuestManager(hud, inventory);
restored.restore(saved, JUNGLE_QUEST_CHAIN_IDS);
check('读档后保留 5 个已完成任务', restored.getCompletedCount() === 5);
check('读档后无激活任务', restored.getActiveQuests().length === 0);

// ===== 7. 中途存档 =====
section('中途存档');
const mid = new QuestManager(hud, inventory);
mid.startChain(JUNGLE_QUEST_CHAIN_IDS);
mid.reportTravel('jungle_ruins');
mid.reportTalk('jungle_warden');
mid.reportKill('jungle_scorpion');
const midSaved = mid.saveState();
const midRestored = new QuestManager(hud, inventory);
midRestored.restore(midSaved, JUNGLE_QUEST_CHAIN_IDS);
const midQuest = midRestored.getQuest('jg_scorpions')!;
check('读档保留毒蝎 1/4 进度', midQuest.stages[0].objective.currentCount === 1, String(midQuest.stages[0].objective.currentCount));
check('读档保留当前任务 jg_scorpions', midRestored.getActiveQuests().map((q) => q.id).join(',') === 'jg_scorpions');

// ===== 7. 攀爬 / 潜行机制 =====
section('攀爬 / 潜行机制');

function makeCharacter(): { obj: any; pos: THREE.Vector3 } {
  const pos = new THREE.Vector3(0, 0, 0);
  const root = { rotation: { y: 0 } };
  let state = 'idle';
  let yaw = 0;
  const obj = {
    getPosition: () => pos,
    getRoot: () => root,
    getCollisionHeight: () => 1.8,
    setTargetYaw: (y: number) => { yaw = y; },
    getTargetYaw: () => yaw,
    setState: (s: string) => { state = s; },
    getState: () => state,
    update: () => undefined,
    resetStateTime: () => undefined,
  };
  return { obj, pos };
}

const baseInput = (): InputState => ({
  forward: false, backward: false, left: false, right: false,
  sprint: false, jump: false, attack: false, interact: false, menu: false, sneak: false,
});
const fwd = new THREE.Vector3(0, 0, -1);
const right = new THREE.Vector3(1, 0, 0);

{
  // 攀爬：靠近藤蔓按住空格上升到顶部
  const { obj, pos } = makeCharacter();
  const pc = new PlayerController(obj);
  pc.setClimbZones([{ x: 0, z: 0, radius: 3, baseY: 0, height: 4 }]);
  let maxY = 0;
  const climbInput = { ...baseInput(), jump: true };
  for (let i = 0; i < 130; i++) {
    pc.setInput(climbInput);
    pc.update(1 / 60, fwd, right);
    maxY = Math.max(maxY, pos.y);
  }
  check('按住空格可攀爬到顶部', maxY >= 3.9, `maxY=${maxY.toFixed(2)}`);
  check('到达顶部后退出攀爬', !pc.getIsClimbing());
}

{
  // 攀爬：中途松开空格会下落
  const { obj, pos } = makeCharacter();
  const pc = new PlayerController(obj);
  pc.setClimbZones([{ x: 0, z: 0, radius: 3, baseY: 0, height: 6 }]);
  for (let i = 0; i < 20; i++) {
    pc.setInput({ ...baseInput(), jump: true });
    pc.update(1 / 60, fwd, right);
  }
  const climbingMid = pc.getIsClimbing();
  const yMid = pos.y;
  for (let i = 0; i < 15; i++) {
    pc.setInput(baseInput());
    pc.update(1 / 60, fwd, right);
  }
  check('攀爬中途处于攀爬状态', climbingMid && yMid > 0.3, `climbing=${climbingMid}, y=${yMid.toFixed(2)}`);
  check('松开空格后退出攀爬并下落', !pc.getIsClimbing() && pos.y < yMid);
}

{
  // 潜行：同样帧数下位移明显小于正常行走
  const runDistance = (sneak: boolean): number => {
    const { obj, pos } = makeCharacter();
    const pc = new PlayerController(obj);
    for (let i = 0; i < 60; i++) {
      pc.setInput({ ...baseInput(), forward: true, sneak });
      pc.update(1 / 60, fwd, right);
    }
    return Math.abs(pos.z);
  };
  const normal = runDistance(false);
  const sneak = runDistance(true);
  check('潜行位移明显小于正常行走', sneak < normal * 0.6, `normal=${normal.toFixed(2)}, sneak=${sneak.toFixed(2)}`);
}

{
  // 沼泽减速
  const walkDistance = (inSwamp: boolean): number => {
    const { obj, pos } = makeCharacter();
    const pc = new PlayerController(obj);
    if (inSwamp) pc.setSlowZones([{ x: 0, z: 0, radius: 10, factor: 0.5 }]);
    for (let i = 0; i < 60; i++) {
      pc.setInput({ ...baseInput(), forward: true });
      pc.update(1 / 60, fwd, right);
    }
    return Math.abs(pos.z);
  };
  const normal = walkDistance(false);
  const swamp = walkDistance(true);
  check('沼泽内移动速度明显降低', swamp < normal * 0.7, `normal=${normal.toFixed(2)}, swamp=${swamp.toFixed(2)}`);
}

// ===== 8. 合成系统 =====
section('合成系统');
const bagSystem = new InventorySystem(30);
const crafting = new CraftingSystem(bagSystem);
check('材料不足时无法合成', !crafting.craft('craft_health_potion').success);
bagSystem.addItem('herb', 2);
bagSystem.addItem('moonflower', 1);
check('材料齐备时合成成功', crafting.craft('craft_health_potion').success);
check('合成扣除材料', bagSystem.getItemQuantity('herb') === 0 && bagSystem.getItemQuantity('moonflower') === 0,
  `herb=${bagSystem.getItemQuantity('herb')}, moonflower=${bagSystem.getItemQuantity('moonflower')}`);
check('合成产出成品', bagSystem.getItemQuantity('small_health_potion') === 1);
check('未知配方合成失败', !crafting.craft('not_exist').success);

// ===== 9. 跨关卡存档隔离 =====
section('跨关卡存档隔离');
const legacyMountain = [{ questId: 'mt_wolves', stage: 0, isCompleted: false, objectiveCount: 1 }];
const jungleScoped = [{ questId: 'jg_scorpions', stage: 0, isCompleted: false, objectiveCount: 2 }];
check('旧存档（仅山地）进入丛林时不恢复',
  selectQuestSaveForLevel(undefined, 'emerald_jungle', legacyMountain) === undefined);
check('山地关兼容旧存档',
  selectQuestSaveForLevel(undefined, 'mountain_pass', legacyMountain)?.length === 1);
check('按关卡存档优先返回本关数据',
  selectQuestSaveForLevel({ mountain_pass: legacyMountain, emerald_jungle: jungleScoped }, 'emerald_jungle', legacyMountain)?.[0].questId === 'jg_scorpions');
check('本关无存档时不串用其它关卡',
  selectQuestSaveForLevel({ mountain_pass: legacyMountain }, 'emerald_jungle', legacyMountain) === undefined);

console.log('\n========================================');
console.log(`M4 丛林任务链验证：${checks - failures}/${checks} 通过`);
console.log('========================================');
if (failures > 0) {
  (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
}
