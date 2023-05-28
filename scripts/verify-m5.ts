/**
 * M5 城市废墟 · 任务链逻辑自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 城市任务链顺序接续（6 个任务）
 * 2. 事件驱动进度：到达广场 / 对话 / 击杀 / 采集能量核心 / BOSS
 * 3. 非本关事件不推进度
 * 4. 奖励结算、存档往返与跨关隔离
 *
 * 运行：npm run verify:m5
 */

import { QuestManager } from '../src/game/quest/QuestManager';
import { CITY_QUEST_CHAIN_IDS } from '../src/data/quests/QuestDefs';
import { selectQuestSaveForLevel } from '../src/game/save/QuestSaveSelection';
import type { InputState } from '../src/types';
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
manager.startChain(CITY_QUEST_CHAIN_IDS);
check('启动后只激活 ct_arrive', activeIds().join(',') === 'ct_arrive', activeIds().join(','));
check('城市任务链共 6 个任务', CITY_QUEST_CHAIN_IDS.length === 6, String(CITY_QUEST_CHAIN_IDS.length));

// ===== 2. 到达广场 / 对话 =====
section('到达广场 / 幸存者对话');
check('非本关地点不推进度', manager.reportTravel('jungle_ruins') === 0);
check('到达废墟广场完成 ct_arrive', manager.reportTravel('ruined_plaza') === 1 && manager.getQuest('ct_arrive')!.isCompleted);
check('随后激活 ct_report', activeIds().join(',') === 'ct_report', activeIds().join(','));
check('错误 NPC 不推进度', manager.reportTalk('camp_scout') === 0);
check('与幸存者对话完成 ct_report', manager.reportTalk('city_survivor') === 1 && manager.getQuest('ct_report')!.isCompleted);
check('随后激活 ct_mechs', activeIds().join(',') === 'ct_mechs', activeIds().join(','));

// ===== 3. 机械守卫 =====
section('击杀机械守卫');
check('丛林怪物不推进城市任务', manager.reportKill('jungle_scorpion') === 0);
for (let i = 0; i < 3; i++) manager.reportKill('mech_guard');
check('机械守卫进度 3/4', manager.getQuest('ct_mechs')!.stages[0].objective.currentCount === 3);
manager.reportKill('mech_guard');
check('摧毁 4 个机械守卫完成 ct_mechs', manager.getQuest('ct_mechs')!.isCompleted);
check('随后激活 ct_cores', activeIds().join(',') === 'ct_cores', activeIds().join(','));

// ===== 4. 能量核心 =====
section('能量核心收集');
manager.reportCollect('scrap_metal');
check('非目标材料不推进度', manager.getQuest('ct_cores')!.stages[0].objective.currentCount === 0);
manager.reportCollect('energy_core');
manager.reportCollect('energy_core');
manager.reportCollect('energy_core');
check('收集 3 个能量核心完成 ct_cores', manager.getQuest('ct_cores')!.isCompleted);
check('随后激活 ct_phantoms', activeIds().join(',') === 'ct_phantoms', activeIds().join(','));

// ===== 5. 幻影与 BOSS =====
section('幻影 / 暗影领主');
for (let i = 0; i < 2; i++) manager.reportKill('phantom');
check('幻影进度 2/3', manager.getQuest('ct_phantoms')!.stages[0].objective.currentCount === 2);
manager.reportKill('phantom');
check('驱散 3 个幻影完成 ct_phantoms', manager.getQuest('ct_phantoms')!.isCompleted);
check('随后激活 ct_boss', activeIds().join(',') === 'ct_boss', activeIds().join(','));
check('其它 BOSS 击杀不推进度', manager.reportKill('ancient_treant') === 0);
manager.reportKill('shadow_lord');
check('击败暗影领主完成 ct_boss', manager.getQuest('ct_boss')!.isCompleted);
check('城市任务链全部完成（6/6）', manager.getCompletedCount() === 6, String(manager.getCompletedCount()));
check('无剩余激活任务', activeIds().length === 0, activeIds().join(','));
check('累计经验 2180', xp === 2180, String(xp));
check('累计金币 1010', gold === 1010, String(gold));
check('发放奖励（large_health_potion/rare_gem/knight_sword）',
  ['large_health_potion', 'rare_gem', 'knight_sword'].every((id) => bag.some((s) => s.itemId === id)),
  bag.map((s) => s.itemId).join(','));

// ===== 6. 存档往返 =====
section('存档往返');
const saved = manager.saveState();
const restored = new QuestManager(hud, inventory);
restored.restore(saved, CITY_QUEST_CHAIN_IDS);
check('读档后保留 6 个已完成任务', restored.getCompletedCount() === 6);
check('读档后无激活任务', restored.getActiveQuests().length === 0);

// ===== 7. 中途存档 =====
section('中途存档');
const mid = new QuestManager(hud, inventory);
mid.startChain(CITY_QUEST_CHAIN_IDS);
mid.reportTravel('ruined_plaza');
mid.reportTalk('city_survivor');
mid.reportKill('mech_guard');
const midSaved = mid.saveState();
const midRestored = new QuestManager(hud, inventory);
midRestored.restore(midSaved, CITY_QUEST_CHAIN_IDS);
const midQuest = midRestored.getQuest('ct_mechs')!;
check('读档保留机械守卫 1/4 进度', midQuest.stages[0].objective.currentCount === 1, String(midQuest.stages[0].objective.currentCount));
check('读档保留当前任务 ct_mechs', midRestored.getActiveQuests().map((q) => q.id).join(',') === 'ct_mechs');

// ===== 8. 跨关卡隔离 =====
section('跨关卡存档隔离');
const cityScoped = [{ questId: 'ct_mechs', stage: 0, isCompleted: false, objectiveCount: 2 }];
const jungleScoped = [{ questId: 'jg_scorpions', stage: 0, isCompleted: false, objectiveCount: 1 }];
check('城市关优先读取本关存档',
  selectQuestSaveForLevel({ emerald_jungle: jungleScoped, ruined_metropolis: cityScoped }, 'ruined_metropolis', undefined)?.[0].questId === 'ct_mechs');
check('进入城市不会串用丛林存档',
  selectQuestSaveForLevel({ emerald_jungle: jungleScoped }, 'ruined_metropolis', undefined) === undefined);
check('旧存档不会串入城市关',
  selectQuestSaveForLevel(undefined, 'ruined_metropolis', jungleScoped) === undefined);

// 确保 InputState 类型被使用（保持脚本与项目类型同步）
const _inputCheck: InputState | null = null;
void _inputCheck;

console.log('\n========================================');
console.log(`M5 城市任务链验证：${checks - failures}/${checks} 通过`);
console.log('========================================');
if (failures > 0) {
  (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
}
