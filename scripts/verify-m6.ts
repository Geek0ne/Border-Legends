/**
 * M6 背包 / 技能树 · 进度逻辑自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 技能点计算（等级奖励 - 已消耗）
 * 2. 前置节点校验、满级限制、根节点保护
 * 3. 节点升级后的技能等级与已解锁技能
 * 4. 快捷栏配置与无效数据回退
 * 5. localStorage 持久化、存档脏数据钳制
 *
 * 运行：npm run verify:m6
 */

import { SkillTreeProgress, SKILL_POINTS_PER_LEVEL } from '../src/game/skills/SkillTreeProgress';

// ===== 浏览器 localStorage 桩 =====
const storage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => storage.clear(),
  key: (index: number) => Array.from(storage.keys())[index] ?? null,
  get length() { return storage.size; },
} as Storage;

const STORAGE_KEY = 'border_legends_skill_tree_v1';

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

// ===== 1. 初始状态与技能点 =====
section('初始状态与技能点');
const progress = new SkillTreeProgress();
check('根节点默认解锁', progress.getNodeLevel('w_root') === 1);
check('普通节点初始为 0 级', progress.getNodeLevel('w_power') === 0);
check('1 级角色没有技能点', progress.getAvailablePoints(1) === 0);
check('10 级角色技能点 = 等级差 × 3', progress.getAvailablePoints(10) === 9 * SKILL_POINTS_PER_LEVEL);
check('初始已用技能点为 0', progress.getSpentPoints() === 0);

// ===== 2. 前置与升级 =====
section('前置校验与节点升级');
const power = progress.getNode('w_power')!;
const whirlwind = progress.getNode('w_whirlwind')!;
const fury = progress.getNode('w_fury')!;
const root = progress.getNode('w_root')!;

check('前置未满足时不能升级', !progress.canUpgrade(whirlwind, 10).ok);
check('前置未满足提示正确', progress.canUpgrade(whirlwind, 10).reason === '需要先解锁前置节点');
check('根节点无需升级', !progress.canUpgrade(root, 10).ok);
check('技能点不足时不能升级', !progress.canUpgrade(power, 1).ok);

check('升级力量训练成功', progress.upgrade(power, 10) === 1);
check('力量训练等级为 1', progress.getNodeLevel('w_power') === 1);
check('升级后已用技能点 = 节点花费', progress.getSpentPoints() === (power.cost ?? 0));
check('升级后可用技能点扣减', progress.getAvailablePoints(10) === 27 - (power.cost ?? 0));

check('前置满足后可升级旋风斩精通', progress.canUpgrade(whirlwind, 10).ok);
check('旋风斩精通升级成功', progress.upgrade(whirlwind, 10) === 1);
check('旋风斩精通技能等级同步', progress.getSkillLevel('whirlwind_strike') === 1);
check('已解锁技能包含旋风斩', progress.getLearnedSkillIds().includes('whirlwind_strike'));

check('满级节点不能继续升级', !progress.canUpgrade(whirlwind, 50).ok);
check('满级提示正确', progress.canUpgrade(whirlwind, 50).reason === '已满级');

// 狂怒起源需要战吼大师（前置链）
check('多前置未满足时不能升级狂怒', !progress.canUpgrade(fury, 10).ok);
check('多前置未满足时等级不变', progress.getNodeLevel('w_fury') === 0);

// ===== 3. 技能点不足与后续升级 =====
section('技能点消耗与不足场景');
const tough = progress.getNode('w_tough')!;
const cry = progress.getNode('w_battle_cry')!;
check('升级坚韧成功', progress.upgrade(tough, 10) === 1);
check('剩余点数不足以升级战吼', !progress.canUpgrade(cry, 10).ok);
check('点数不足提示正确', progress.canUpgrade(cry, 10).reason?.includes('技能点不足') === true);
check('升到 11 级后可升级战吼', progress.canUpgrade(cry, 11).ok);
check('升级战吼大师成功', progress.upgrade(cry, 11) === 1);
check('连续升级后战吼技能等级为 1', progress.getSkillLevel('battle_cry') === 1);
const availableAfter = progress.getAvailablePoints(11);
check('剩余技能点计算正确', availableAfter === 30 - 5 - 8 - 5 - 10, `actual=${availableAfter}`);
check('剩余点数不足以继续升级狂怒', !progress.canUpgrade(fury, 11).ok);
check('高等级后可以升级狂怒', progress.canUpgrade(fury, 16).ok);

// ===== 4. 快捷栏配置 =====
section('快捷栏配置');
const defaults = ['power_strike', 'whirlwind_strike', 'shield_bash', 'battle_cry'];
check('未配置时返回默认快捷栏', JSON.stringify(progress.getBarSkills(defaults)) === JSON.stringify(defaults));
progress.setBarSkill(0, 'fireball');
check('装备火球到 1 号位', progress.getBarSkills(defaults)[0] === 'fireball');
progress.setBarSkill(1, 'not_a_skill');
check('无效技能不会被装备', progress.getBarSkills(defaults)[1] === 'whirlwind_strike');
progress.setBarSkill(9, 'fireball');
check('无效槽位不会写入', progress.getBarSkills(defaults)[0] === 'fireball');

// ===== 5. 持久化 =====
section('持久化与存档恢复');
const reloaded = new SkillTreeProgress();
check('新实例读取力量训练等级', reloaded.getNodeLevel('w_power') === 1);
check('新实例读取旋风斩精通等级', reloaded.getNodeLevel('w_whirlwind') === 1);
check('新实例恢复快捷栏火球', reloaded.getBarSkills(defaults)[0] === 'fireball');
check('新实例技能点消耗一致', reloaded.getSpentPoints() === progress.getSpentPoints());

// 脏数据：越界等级应被钳制，未知节点丢弃
storage.set(STORAGE_KEY, JSON.stringify({
  levels: { w_power: 99, w_tough: -2, unknown_node: 3 },
  barSkills: ['fireball', 'battle_cry'],
}));
const sanitized = new SkillTreeProgress();
check('超上限等级被钳制到 maxLevel', sanitized.getNodeLevel('w_power') === power.maxLevel);
check('负数等级被钳制为 0', sanitized.getNodeLevel('w_tough') === 0);
check('未知节点被忽略', sanitized.getNode('unknown_node') === undefined);
check('快捷栏保留有效条目', sanitized.getBarSkills(defaults)[0] === 'fireball');
check('快捷栏缺失条目回退默认值', sanitized.getBarSkills(defaults)[2] === 'shield_bash');

// 损坏 JSON 不应抛异常
storage.set(STORAGE_KEY, '{broken json');
let corruptOk = true;
try {
  const corrupt = new SkillTreeProgress();
  corruptOk = corrupt.getSpentPoints() === 0 && corrupt.getBarSkills(defaults)[0] === defaults[0];
} catch {
  corruptOk = false;
}
check('损坏存档回退默认状态', corruptOk);

console.log('\n========================================');
console.log(`M6 背包/技能树验证：${checks - failures}/${checks} 通过`);
console.log('========================================');
process.exit(failures === 0 ? 0 : 1);
