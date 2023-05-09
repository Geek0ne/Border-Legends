/**
 * M3 山地关卡 · 任务链逻辑自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 任务链顺序接续（5 个任务）
 * 2. 事件驱动进度：到达地点 / 击杀 / 采集 / BOSS
 * 3. 不匹配事件不推进度
 * 4. 奖励结算与存档往返
 *
 * 运行：npm run verify:m3
 */

import { QuestManager } from '../src/game/quest/QuestManager';
import { MOUNTAIN_QUEST_CHAIN_IDS } from '../src/data/quests/QuestDefs';
import type { HUDSystem } from '../src/game/hud/HUDSystem';
import type { InventorySystem } from '../src/systems/InventorySystem';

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

// ===== 测试替身 =====
let xp = 0;
let gold = 0;
const notifications: string[] = [];
const hud = {
  showNotification: (msg: string) => notifications.push(msg),
  addXP: (amount: number) => { xp += amount; },
  addGold: (amount: number) => { gold += amount; },
  setActiveQuests: () => undefined,
} as unknown as HUDSystem;

const bag: Array<{ itemId: string; quantity: number }> = [];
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
manager.startChain(MOUNTAIN_QUEST_CHAIN_IDS);
check('启动后只激活第一个任务 mt_camp', activeIds().join(',') === 'mt_camp', activeIds().join(','));
check('任务链共 5 个任务', MOUNTAIN_QUEST_CHAIN_IDS.length === 5, String(MOUNTAIN_QUEST_CHAIN_IDS.length));

// ===== 2. 到达地点 + NPC 对话 =====
section('到达地点 / NPC 对话');
const travelHits = manager.reportTravel('mountain_camp');
check('到达山地营地推进 1 个任务', travelHits === 1, String(travelHits));
check('进入「向营地斥候报到」阶段', manager.getQuest('mt_camp')!.stage === 1, String(manager.getQuest('mt_camp')!.stage));
check('未对话前任务链不接续', activeIds().join(',') === 'mt_camp', activeIds().join(','));
check('与非目标 NPC 对话不推进度', manager.reportTalk('village_chief') === 0);
const talkHits = manager.reportTalk('camp_scout');
check('与营地斥候对话完成 mt_camp', talkHits === 1 && manager.getQuest('mt_camp')!.isCompleted, String(talkHits));
check('mt_camp 完成后激活 mt_wolves', activeIds().join(',') === 'mt_wolves', activeIds().join(','));

// ===== 3. 击杀计数 =====
section('击杀计数（KILL）');
check('非目标怪物不推进度', manager.reportKill('slime') === 0, String(manager.reportKill('slime')));
manager.reportKill('wolf');
manager.reportKill('wolf');
const wolves = manager.getQuest('mt_wolves')!;
check('灰狼进度 2/3', wolves.stages[0].objective.currentCount === 2, String(wolves.stages[0].objective.currentCount));
manager.reportKill('wolf');
check('第 3 只灰狼后完成 mt_wolves', manager.getQuest('mt_wolves')!.isCompleted);
check('随后激活 mt_ore', activeIds().join(',') === 'mt_ore', activeIds().join(','));

// ===== 4. 采集计数 =====
section('采集计数（COLLECT）');
manager.reportCollect('iron_ore');
manager.reportCollect('iron_ore');
manager.reportCollect('iron_ore');
check('采集 3 个铁矿后完成 mt_ore', manager.getQuest('mt_ore')!.isCompleted);
check('随后激活 mt_skeletons', activeIds().join(',') === 'mt_skeletons', activeIds().join(','));

// ===== 5. 精英怪 / BOSS =====
section('BOSS 任务');
for (let i = 0; i < 4; i++) manager.reportKill('skeleton');
check('击杀 4 个骷髅后完成 mt_skeletons', manager.getQuest('mt_skeletons')!.isCompleted);
check('随后激活 mt_boss（岩巨人）', activeIds().join(',') === 'mt_boss', activeIds().join(','));
check('BOSS 未刷新前不应有 BOSS 任务进度', manager.getQuest('mt_boss')!.stages[0].objective.currentCount === 0);
manager.reportKill('rock_giant');
check('击杀岩巨人后完成 mt_boss', manager.getQuest('mt_boss')!.isCompleted);
check('任务链全部完成（5/5）', manager.getCompletedCount() === 5, String(manager.getCompletedCount()));
check('无剩余激活任务', activeIds().length === 0, activeIds().join(','));
check('累计经验 970', xp === 970, String(xp));
check('累计金币 440', gold === 440, String(gold));
check('发放装备奖励（iron_helm/knight_sword/rare_gem）',
  ['iron_helm', 'knight_sword', 'rare_gem'].every((id) => bag.some((s) => s.itemId === id)),
  bag.map((s) => s.itemId).join(','));
check('产生任务完成通知', notifications.some((n) => n.includes('任务完成')), String(notifications.length));

// ===== 6. 存档往返 =====
section('存档往返');
const saved = manager.saveState();
const restored = new QuestManager(hud, inventory);
restored.restore(saved, MOUNTAIN_QUEST_CHAIN_IDS);
check('读档后保留 5 个已完成任务', restored.getCompletedCount() === 5, String(restored.getCompletedCount()));
check('读档后无激活任务', restored.getActiveQuests().length === 0, String(restored.getActiveQuests().length));

// ===== 7. 中途存档（阶段 + 计数） =====
section('中途存档');
const mid = new QuestManager(hud, inventory);
mid.startChain(MOUNTAIN_QUEST_CHAIN_IDS);
mid.reportTravel('mountain_camp');
mid.reportTalk('camp_scout');
mid.reportKill('wolf');
const midSaved = mid.saveState();
const midRestored = new QuestManager(hud, inventory);
midRestored.restore(midSaved, MOUNTAIN_QUEST_CHAIN_IDS);
const midQuest = midRestored.getQuest('mt_wolves')!;
check('读档保留灰狼 1/3 进度', midQuest.stages[0].objective.currentCount === 1, String(midQuest.stages[0].objective.currentCount));
check('读档保留当前任务 mt_wolves', midRestored.getActiveQuests().map((q) => q.id).join(',') === 'mt_wolves');

// ===== 汇总 =====
console.log('\n========================================');
console.log(`M3 任务链验证：${checks - failures}/${checks} 通过`);
console.log('========================================');
if (failures > 0) {
  (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
}
