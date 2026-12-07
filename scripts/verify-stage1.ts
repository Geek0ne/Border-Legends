/**
 * Stage 1 (v0.2) 战斗系统完善 · 自动验证（不需要浏览器 / GPU）
 *
 * 覆盖：
 * 1. 被动技能加成数值正确性（含等级缩放、多被动叠加）
 * 2. 未解锁被动不生效（技能树等级 0 / 空等级表）
 * 3. 被动接入伤害计算（DamageCalculator / CombatSystem / SkillManager）
 * 4. 装备 / 卸下属性变化（统一属性汇总管线）
 * 5. 背包往返（装备不占格、卸下回背包、格子占用、等级需求）
 * 6. 存档 / 读档往返（背包 + 装备 + 属性一致）
 *
 * 运行：npm run verify:stage1
 */

import {
  computePassiveModifiers, createEmptyPassiveModifiers, applyPassiveRegen,
  warriorMightAttackPercent, furyGenesisProcChance, furyGenesisAttackPercent,
} from '../src/game/skills/PassiveEffects';
import { SkillTreeProgress, SKILL_POINTS_PER_LEVEL } from '../src/game/skills/SkillTreeProgress';
import { SkillManager } from '../src/game/skills/SkillManager';
import { SKILL_DATABASE } from '../src/game/skills/SkillDatabase';
import {
  aggregateCombatStats, sumEquipmentBonuses, buildEnemyCombatStats,
} from '../src/game/combat/StatPipeline';
import { DamageCalculator } from '../src/game/combat/DamageCalculator';
import { CombatSystem } from '../src/game/combat/CombatSystem';
import * as THREE from 'three';
import { InventorySystem } from '../src/systems/InventorySystem';
import { SaveSystem } from '../src/game/save/SaveSystem';
import type {
  PlayerSaveData, InventorySaveData, WorldSaveData, GameSettingsSaveData,
} from '../src/game/save/SaveSystem';
import type { CharacterStats, ItemDef, InventorySlot } from '../src/types';
import type { CombatStats } from '../src/types/combat';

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

/** 确定性随机源：按序返回给定值（不足时重复最后一个） */
function seqRng(values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

/** 全部掷骰都不触发（无闪避 / 无格挡 / 无暴击） */
const NO_PROC_RNG = seqRng([0.99, 0.99, 0.99]);
/** 命中后强制暴击（闪避 / 格挡不触发） */
const FORCE_CRIT_RNG = seqRng([0.99, 0.99, 0.0]);

const BASE: CharacterStats = { maxHp: 100, maxMp: 50, attack: 20, defense: 10, speed: 8, magic: 15 };

function makeStats(partial: Partial<CombatStats>): CombatStats {
  return {
    id: 't', hp: 100, maxHp: 100, mp: 50, maxMp: 50,
    attack: 0, defense: 0, magic: 0, magicDefense: 0, speed: 5,
    critRate: 0, critDamage: 1.5, dodgeRate: 0, blockRate: 0, knockbackResist: 0,
    ...partial,
  };
}

// ===== 1. 被动技能效果数值 =====
section('被动技能效果数值（computePassiveModifiers）');
const empty = computePassiveModifiers({});
check('空等级表 → 全部修正为 0',
  empty.critChance === 0 && empty.damageBonus === 0 && empty.hpRegenPercent === 0
  && empty.statPercent.attack === 0 && empty.healBonus === 0);
check('未解锁条目（等级 0）不生效', computePassiveModifiers({ keen_eye: 0 }).critChance === 0);
check('未知被动 id 被忽略', computePassiveModifiers({ not_a_passive: 5 }).critChance === 0);

const keen2 = computePassiveModifiers({ keen_eye: 2 });
check('锐眼 Lv2 → 暴击率 +10 点', keen2.critChance === 10, `actual=${keen2.critChance}`);
check('锐眼只影响暴击率', keen2.dodgeChance === 0 && keen2.damageBonus === 0);

const iron1 = computePassiveModifiers({ iron_skin: 1 });
check('铁壁 Lv1 → 防御 +20%', iron1.statPercent.defense === 20, `actual=${iron1.statPercent.defense}`);
const iron5 = computePassiveModifiers({ iron_skin: 5 });
check('铁壁 Lv5 → 防御 +100%（等级线性缩放）', iron5.statPercent.defense === 100);

const vitality3 = computePassiveModifiers({ vitality_link: 3 });
check('生命链接 Lv3 → 每秒回复 3% 最大 HP', vitality3.hpRegenPercent === 3);
const mana2 = computePassiveModifiers({ mana_flow: 2 });
check('魔力流动 Lv2 → 每秒回复 2% 最大 MP', mana2.mpRegenPercent === 2);

const empathy = computePassiveModifiers({ empathy: 1 });
check('共情 Lv1 → 治疗 +20%', empathy.healBonus === 20);
const cdr = computePassiveModifiers({ cooldown_mastery: 2 });
check('冷却掌控 Lv2 → 冷却缩减 20%', cdr.cooldownReduction === 20);

const arcane = computePassiveModifiers({ arcane_mastery: 2 });
check('奥术掌控 Lv2 → 法伤 +30%',
  arcane.magicDamageBonus === 30 && arcane.damageBonus === 0);
check('奥术掌控 Lv2 → 智力 +30%、MP 消耗 -10%',
  arcane.statPercent.magic === 30 && arcane.mpCostReduction === 10);

const frost = computePassiveModifiers({ frost_affinity: 1 });
check('冰霜亲和 Lv1 → 冰伤 +10%（不影响其它元素）',
  frost.elementDamageBonus.ice === 10
  && frost.elementDamageBonus.fire === 0 && frost.damageBonus === 0);

check('敏捷 Lv1 → 闪避 +3 点', computePassiveModifiers({ agile_feet: 1 }).dodgeChance === 3);
check('快速学习 Lv2 → 经验 +40%', computePassiveModifiers({ quick_learning: 2 }).xpBonus === 40);
const lucky = computePassiveModifiers({ lucky_find: 1 });
check('幸运发现 Lv1 → 掉落 +10%、金币 +15%',
  lucky.dropBonus === 10 && lucky.goldBonus === 15);

const multi = computePassiveModifiers({ keen_eye: 1, agile_feet: 2, arcane_mastery: 1 });
check('多被动叠加：暴击 +5、闪避 +6、法伤 +15',
  multi.critChance === 5 && multi.dodgeChance === 6 && multi.magicDamageBonus === 15);

// ===== 2. 动态触发被动 =====
section('动态触发被动（战士之力 / 狂怒起源）');
check('战士之力满血不加成', warriorMightAttackPercent(1, 1) === 0);
check('战士之力半血 Lv1 → 攻击 +25%', warriorMightAttackPercent(1, 0.5) === 25,
  `actual=${warriorMightAttackPercent(1, 0.5)}`);
check('战士之力残血 Lv2 → 攻击 +90%', warriorMightAttackPercent(2, 0.01) === 90);
check('战士之力未解锁 → 0', warriorMightAttackPercent(0, 0.1) === 0);
check('狂怒起源 Lv3 → 叠层概率 45%', furyGenesisProcChance(3) === 45);
check('狂怒起源 Lv2 三层 → 攻击 +18%', furyGenesisAttackPercent(2, 3) === 18);
check('狂怒层数封顶 5', furyGenesisAttackPercent(1, 99) === 15);
const dyn = computePassiveModifiers({ warrior_might: 1, fury_genesis: 1 });
check('动态被动记录等级、不进静态修正',
  dyn.warriorMightLevel === 1 && dyn.furyGenesisLevel === 1
  && dyn.critChance === 0 && dyn.statPercent.attack === 0);

// ===== 3. 属性汇总管线 =====
section('属性汇总管线（基础 + 装备 + 被动）');
const bare = aggregateCombatStats({ base: BASE });
check('无装备无被动 = 基础属性',
  bare.attack === 20 && bare.defense === 10 && bare.magic === 15
  && bare.maxHp === 100 && bare.speed === 8);
check('默认派生属性正确',
  bare.critRate === 0.05 && bare.critDamage === 1.5 && bare.dodgeRate === 0.05);

const ironSword: ItemDef = {
  id: 'v_iron_sword', name: '铁剑', type: 'weapon', rarity: 'common',
  isStackable: false, isEquipment: true, equipSlot: 'mainHand',
  attack: 5, defense: 0, critRate: 0, critDamage: 0,
};
const ironHelm: ItemDef = {
  id: 'v_iron_helm', name: '铁盔', type: 'armor', rarity: 'common',
  isStackable: false, isEquipment: true, equipSlot: 'head', defense: 5,
};
const swordBonuses = sumEquipmentBonuses([ironSword, ironHelm]);
check('装备加成合计正确',
  swordBonuses.attack === 5 && swordBonuses.defense === 5 && swordBonuses.critRate === 0);

const withSword = aggregateCombatStats({ base: BASE, equipment: swordBonuses });
check('装备加成进入战斗属性', withSword.attack === 25 && withSword.defense === 15);

const withSwordAndPassive = aggregateCombatStats({
  base: BASE, equipment: swordBonuses, passives: computePassiveModifiers({ iron_skin: 1 }),
});
check('被动百分比作用于「基础 + 装备」', withSwordAndPassive.defense === 18,
  `actual=${withSwordAndPassive.defense}`);

const critEquip = sumEquipmentBonuses([
  { ...ironSword, critRate: 2, critDamage: 20 } as ItemDef,
]);
const critStats = aggregateCombatStats({
  base: BASE, equipment: critEquip, passives: computePassiveModifiers({ keen_eye: 1 }),
});
check('暴击派生 = 默认 + 装备百分点 + 被动百分点',
  critStats.critRate === 0.12, `actual=${critStats.critRate}`);
check('暴伤派生 = 默认 + 装备百分比', critStats.critDamage === 1.7);

const dynamic = aggregateCombatStats({
  base: BASE,
  passives: computePassiveModifiers({ warrior_might: 1 }),
  hpRatio: 0.5,
});
check('战士之力动态加成进入攻击', dynamic.attack === 25, `actual=${dynamic.attack}`);

// ===== 4. 被动接入伤害计算（DamageCalculator） =====
section('被动接入伤害计算（DamageCalculator）');
const attacker = makeStats({ attack: 20 });
const defender = makeStats({ defense: 0 });

const baseHit = DamageCalculator.calculateDamage(
  attacker, defender, null, 0, 'physical', 'none', true, { rng: NO_PROC_RNG },
);
check('无被动基础伤害 = 攻击 × 0.5', baseHit.damage === 10 && !baseHit.isCrit,
  `actual=${baseHit.damage}`);

const noPassiveAgain = DamageCalculator.calculateDamage(
  attacker, defender, null, 0, 'physical', 'none', true,
  { attacker: createEmptyPassiveModifiers(), rng: NO_PROC_RNG },
);
check('未解锁被动（空修正）不改变伤害', noPassiveAgain.damage === baseHit.damage);

const damageBonusMods = computePassiveModifiers({});
damageBonusMods.damageBonus = 10;
const boosted = DamageCalculator.calculateDamage(
  attacker, defender, null, 0, 'physical', 'none', true,
  { attacker: damageBonusMods, rng: NO_PROC_RNG },
);
check('被动伤害加成 +10% 生效', boosted.damage === 11, `actual=${boosted.damage}`);

const critted = DamageCalculator.calculateDamage(
  attacker, defender, null, 0, 'physical', 'none', true,
  { attacker: computePassiveModifiers({ keen_eye: 1 }), rng: FORCE_CRIT_RNG },
);
check('被动暴击率生效（基础暴击 0 也能暴击）',
  critted.isCrit && critted.damage === 15, `actual=${critted.damage}`);

const armored = makeStats({ defense: 100 });
const mitigated = DamageCalculator.calculateDamage(
  attacker, armored, null, 0, 'physical', 'none', true, { rng: NO_PROC_RNG },
);
check('防御减免生效（防御 100 → 伤害减半）', mitigated.damage === 5, `actual=${mitigated.damage}`);

const mage = makeStats({ magic: 0, attack: 0 });
const fireball = SKILL_DATABASE['fireball'];
const fireHit = DamageCalculator.calculateDamage(
  mage, defender, fireball, 0, 'magic', 'fire', false,
  { attacker: computePassiveModifiers({ arcane_mastery: 1 }), rng: NO_PROC_RNG },
);
check('法术被动加成 + 元素系数生效（远程 0.85 系数）',
  fireHit.damage === Math.floor(25 * 0.85 * 1.2 * 1.15), `actual=${fireHit.damage}`);

const iceHit = DamageCalculator.calculateDamage(
  mage, defender, SKILL_DATABASE['ice_shard'], 0, 'magic', 'ice', false,
  { attacker: computePassiveModifiers({ frost_affinity: 1 }), rng: NO_PROC_RNG },
);
check('冰霜亲和只放大冰伤',
  iceHit.damage === Math.floor(20 * 0.85 * 1.2 * 1.1), `actual=${iceHit.damage}`);

const dodger = makeStats({ dodgeRate: 0 });
const dodged = DamageCalculator.calculateDamage(
  attacker, dodger, null, 0, 'physical', 'none', true,
  { defender: computePassiveModifiers({ agile_feet: 1 }), rng: seqRng([0.0]) },
);
check('被动闪避生效', dodged.isDodged && dodged.damage === 0);

const healBase = DamageCalculator.calculateHeal(makeStats({ magic: 50 }), 100, 1);
check('基础治疗 = 基础 + 魔力 × 系数', healBase === 150);
const healBoosted = DamageCalculator.calculateHeal(
  makeStats({ magic: 50 }), 100, 1, { attacker: computePassiveModifiers({ empathy: 1 }) },
);
check('被动治疗加成 +20% 生效', healBoosted === 180, `actual=${healBoosted}`);

// ===== 5. CombatSystem / SkillManager 集成 =====
section('战斗系统集成（CombatSystem / SkillManager）');
const combat = new CombatSystem([SKILL_DATABASE['power_strike']]);
const attackerMods = computePassiveModifiers({});
attackerMods.damageBonus = 50;
combat.setPassiveResolver((id) => (id === 'hero' ? attackerMods : undefined));
combat.setRng(NO_PROC_RNG);
combat.registerCombatant({
  id: 'hero', name: '英雄', position: new THREE.Vector3(0, 0, 0),
  stats: makeStats({ id: 'hero', attack: 20, magic: 50 }), effects: [], isAlive: true, state: 'idle',
});
combat.registerCombatant({
  id: 'dummy', name: '木桩', position: new THREE.Vector3(1, 0, 0),
  stats: makeStats({ id: 'dummy', hp: 200, maxHp: 400 }), effects: [], isAlive: true, state: 'idle',
});
const hitEvent = combat.basicAttack('hero', 'dummy');
check('CombatSystem 攻击含被动加成（20 × 1.5 = 30）',
  hitEvent !== null && hitEvent.calculation.damage === 30,
  `actual=${hitEvent?.calculation.damage}`);
check('目标 HP 同步扣减', combat.getCombatant('dummy')!.stats.hp === 170);

const healMods = computePassiveModifiers({ empathy: 1 });
combat.setPassiveResolver((id) => (id === 'hero' ? healMods : undefined));
combat.getCombatant('dummy')!.stats.hp = 100;
combat.heal('dummy', 'hero', 100, 1);
check('CombatSystem 治疗含被动加成（150 × 1.2 = 180）',
  combat.getCombatant('dummy')!.stats.hp === 280,
  `hp=${combat.getCombatant('dummy')!.stats.hp}`);

const regenMods = computePassiveModifiers({ vitality_link: 1, mana_flow: 1 });
combat.setPassiveResolver((id) => (id === 'hero' ? regenMods : undefined));
const hero = combat.getCombatant('hero')!;
hero.stats.maxHp = 200; hero.stats.hp = 100;
hero.stats.maxMp = 100; hero.stats.mp = 0;
combat.tickPassives(2);
check('被动每秒回复生效（2 秒 → HP +4、MP +2）',
  hero.stats.hp === 104 && hero.stats.mp === 2,
  `hp=${hero.stats.hp}, mp=${hero.stats.mp}`);
const dummyBefore = combat.getCombatant('dummy')!.stats.hp;
combat.tickPassives(2);
check('无被动实体不回复', combat.getCombatant('dummy')!.stats.hp === dummyBefore);
const regen5s = applyPassiveRegen(
  { hp: 50, mp: 10, maxHp: 200, maxMp: 100 }, computePassiveModifiers({ vitality_link: 2 }), 5,
);
check('回复不溢出最大值', regen5s.hp === 70 && regen5s.mp === 10);

const skillMgr = new SkillManager();
skillMgr.registerSkill(SKILL_DATABASE['fireball']);
check('默认技能消耗 20', skillMgr.getEffectiveCost('fireball') === 20);
skillMgr.setCombatModifiers({ mpCostReduction: 20, cooldownReduction: 10 });
check('被动 MP 减免生效（20 → 16）', skillMgr.getEffectiveCost('fireball') === 16);
check('被动冷却缩减生效（3 → 2.7）',
  Math.abs(skillMgr.getEffectiveCooldown('fireball') - 2.7) < 1e-9,
  `actual=${skillMgr.getEffectiveCooldown('fireball')}`);
const paid = skillMgr.useSkill('fireball', 16, 100);
check('释放技能按减免后消耗扣蓝', paid === 16, `actual=${paid}`);
check('冷却进入缩减后计时',
  Math.abs(skillMgr.getCooldownRemaining('fireball') - 2.7) < 1e-9);

// ===== 6. 技能树 → 被动等级 =====
section('技能树被动等级（SkillTreeProgress）');
storage.clear();
const tree = new SkillTreeProgress();
check('未升级时被动等级为 0', tree.getPassiveLevel('iron_skin') === 0);
check('未升级时被动不进入等级表',
  Object.keys(tree.getUnlockedPassiveLevels()).length === 0);
const tough = tree.getNode('w_tough')!;
tree.upgrade(tough, 10);
check('升级后被动等级 = 节点等级', tree.getPassiveLevel('iron_skin') === 1);
const passiveLevels = tree.getUnlockedPassiveLevels();
check('等级表包含已解锁被动', passiveLevels['iron_skin'] === 1);
check('技能树被动直接进入结算管线',
  computePassiveModifiers(passiveLevels).statPercent.defense === 20);
check('技能点规则保持（每级 3 点）', tree.getAvailablePoints(10) === 9 * SKILL_POINTS_PER_LEVEL - (tough.cost ?? 0));

// ===== 7. 装备 / 卸下与背包联动 =====
section('装备 / 卸下与背包联动（InventorySystem）');
const bag = new InventorySystem(30);
check('添加 2 把铁剑 → 数量 2', bag.addItem('iron_sword', 2) && bag.getItemQuantity('iron_sword') === 2);
check('非堆叠每份占 1 格', bag.getSize().current === 2, `used=${bag.getSize().current}`);
bag.addItem('herb', 99);
check('堆叠物品 99 个占 1 格', bag.getSize().current === 3, `used=${bag.getSize().current}`);

check('装备铁剑成功', bag.equipItem('iron_sword', 1));
check('装备后背包数量 -1', bag.getItemQuantity('iron_sword') === 1);
check('装备中的物品不占背包格', bag.getSize().current === 2, `used=${bag.getSize().current}`);
check('装备状态可查询', bag.isEquipped('iron_sword') && bag.getEquippedId('mainHand') === 'iron_sword');
const equipBonuses = bag.getEquipmentBonuses();
check('装备属性进入加成合计', equipBonuses.attack === 5, `actual=${equipBonuses.attack}`);

const equippedStats = aggregateCombatStats({
  base: BASE, equipment: bag.getEquipmentBonuses(),
});
check('装备加成进入战斗属性汇总', equippedStats.attack === 25);

check('卸下铁剑成功', bag.unequipItem('mainHand'));
check('卸下回背包数量 +1', bag.getItemQuantity('iron_sword') === 2);
check('卸下后加成清零', bag.getEquipmentBonuses().attack === 0);
check('卸下后重新占格', bag.getSize().current === 3, `used=${bag.getSize().current}`);

// 槽位替换：旧装备自动回背包
bag.addItem('warrior_sword', 1);
bag.equipItem('iron_sword', 1);
check('替换槽位：装备勇士之剑', bag.equipItem('warrior_sword', 10));
check('旧武器回背包', bag.getItemQuantity('iron_sword') === 2);
check('新武器生效', bag.getEquipmentBonuses().attack === 12);
check('同 id 重复装备幂等', bag.equipItem('warrior_sword', 10) && bag.getItemQuantity('warrior_sword') === 0);

// 等级需求
bag.addItem('lucky_amulet', 1);
check('等级不足不能装备护符', !bag.equipItem('lucky_amulet', 4));
check('等级满足后可装备护符', bag.equipItem('lucky_amulet', 5));
check('饰品槽位生效', bag.getEquippedId('amulet') === 'lucky_amulet');
check('多槽位加成合计正确',
  bag.getEquipmentBonuses().attack === 12 && bag.getEquipmentBonuses().critRate === 6
  && bag.getEquipmentBonuses().critDamage === 20 && bag.getEquipmentBonuses().defense === 4,
  `actual=${JSON.stringify(bag.getEquipmentBonuses())}`);

// 装备栏往返 + 背包状态
const savedBag: InventorySlot[] = bag.saveState();
const savedEquip = bag.saveEquipmentState();
check('装备状态序列化完整',
  savedEquip['mainHand'] === 'warrior_sword' && savedEquip['amulet'] === 'lucky_amulet'
  && savedEquip['head'] === null);
check('背包序列化保留数量', savedBag.find((s) => s.itemId === 'iron_sword')?.quantity === 2);

// 格子占用边界：背包满时卸下失败
const tiny = new InventorySystem(2);
tiny.addItem('iron_sword', 1);
tiny.addItem('iron_helm', 1);
check('小背包装满 2 格', tiny.getSize().current === 2);
tiny.equipItem('iron_helm', 1);
tiny.addItem('herb', 1);
check('装备腾出的格子可被占用', tiny.getSize().current === 2 && tiny.getItemQuantity('herb') === 1);
check('背包满时卸下失败', !tiny.unequipItem('head'));
check('卸下失败后装备仍在', tiny.isEquipped('iron_helm'));

// 消耗品行为回归保护
const bag2 = new InventorySystem(10);
bag2.addItem('small_health_potion', 3);
const potionResult = bag2.useConsumable('small_health_potion');
check('消耗品使用行为保持', potionResult.success && bag2.getItemQuantity('small_health_potion') === 2);
check('hasItem 语义保持', bag2.hasItem('small_health_potion', 2) && !bag2.hasItem('small_health_potion', 3));

// ===== 8. 存档 / 读档往返 =====
section('存档 / 读档往返（SaveSystem）');
const roundTrip = new InventorySystem(30);
roundTrip.addItem('iron_sword', 1);
roundTrip.addItem('copper_ring', 1);
roundTrip.addItem('herb', 5);
roundTrip.addItem('small_health_potion', 2);
roundTrip.equipItem('iron_sword', 1);
roundTrip.equipItem('copper_ring', 1);
const beforeBonuses = roundTrip.getEquipmentBonuses();
const beforeStats = aggregateCombatStats({ base: BASE, equipment: beforeBonuses });

const playerSave: PlayerSaveData = {
  id: 'player_1', name: '冒险者',
  position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
  level: 6, hp: 80, maxHp: 100, mp: 30, maxMp: 50,
  xp: 120, xpToNextLevel: 200,
  stats: {
    attack: beforeStats.attack, magic: beforeStats.magic,
    defense: beforeStats.defense, magicDefense: beforeStats.magicDefense,
    speed: beforeStats.speed, dodgeRate: beforeStats.dodgeRate,
    critRate: beforeStats.critRate, critDamage: beforeStats.critDamage,
  },
  skills: ['power_strike'], currentScene: 'mountain_pass',
  scenePosition: { x: 1, y: 2, z: 3 },
};
const invSave: InventorySaveData[] = roundTrip.saveState().map((slot, i) => ({
  itemId: slot.itemId, instanceId: `${slot.itemId}_${i}`,
  quantity: slot.quantity, level: 1, durability: undefined, enchantment: 0,
}));
const worldSave: WorldSaveData = {
  enemiesDefeated: [], questProgress: {}, collectiblesCollected: [],
  unlockedAreas: ['mountain_pass'], worldEventTriggers: {},
};
const settingsSave: GameSettingsSaveData = {
  volume: 0.8, mouseSensitivity: 1, showHealthBar: true, showManaBar: true,
  showMiniMap: true, showQuestLog: true, cameraDistance: 8, cameraPitch: 0.35,
};
const saveData = SaveSystem.createSaveData(
  playerSave, invSave, roundTrip.saveEquipmentState(), 350, worldSave, settingsSave,
);
check('存档写入成功', SaveSystem.saveGame(saveData));
const loaded = SaveSystem.loadGame();
check('读档成功且非空', loaded !== null);
check('读档后装备栏一致',
  loaded!.equipment['mainHand'] === 'iron_sword' && loaded!.equipment['amulet'] === null
  && loaded!.equipment['ring'] === 'copper_ring',
  `equip=${JSON.stringify(loaded!.equipment)}`);

const restored = new InventorySystem(30);
restored.loadState(loaded!.inventory.map((inv) => ({ itemId: inv.itemId, quantity: inv.quantity })));
restored.loadEquipmentState(loaded!.equipment);
check('读档后背包一致（装备中的铁剑/戒指不占背包）',
  restored.getItemQuantity('iron_sword') === 0
  && restored.getItemQuantity('copper_ring') === 0
  && restored.getItemQuantity('herb') === 5
  && restored.getItemQuantity('small_health_potion') === 2);
check('读档后装备状态一致',
  restored.isEquipped('iron_sword') && restored.isEquipped('copper_ring')
  && restored.getEquippedId('mainHand') === 'iron_sword');
const afterBonuses = restored.getEquipmentBonuses();
check('读档后装备加成一致',
  afterBonuses.attack === beforeBonuses.attack
  && afterBonuses.defense === beforeBonuses.defense
  && afterBonuses.critRate === beforeBonuses.critRate,
  `before=${JSON.stringify(beforeBonuses)} after=${JSON.stringify(afterBonuses)}`);
const afterStats = aggregateCombatStats({ base: BASE, equipment: afterBonuses });
check('读档后战斗属性一致（存档/读档往返）',
  afterStats.attack === beforeStats.attack
  && afterStats.defense === beforeStats.defense
  && afterStats.critRate === beforeStats.critRate
  && afterStats.critDamage === beforeStats.critDamage);

// 脏数据防御
restored.loadEquipmentState({
  mainHand: 'not_an_item', head: 'iron_sword', ring: null, chest: undefined,
});
check('未知物品 / 槽位不匹配被忽略',
  restored.getEquippedId('mainHand') === null && restored.getEquippedId('head') === null);
restored.loadEquipmentState(null);
check('空存档装备栏恢复为空', restored.getEquippedId('mainHand') === null);

// 敌人战斗属性构建（伤害结算共用）
const enemyStats = buildEnemyCombatStats({ id: 'wolf', hp: 50, attack: 10, defense: 5 });
check('敌人属性构建正确',
  enemyStats.attack === 10 && enemyStats.defense === 5 && enemyStats.magicDefense === 5);

console.log('\n========================================');
console.log(`验证完成: ${checks - failures}/${checks} 通过`);
if (failures > 0) {
  console.log(`❌ 失败 ${failures} 项`);
  process.exit(1);
} else {
  console.log('✅ Stage 1（v0.2 战斗系统完善）全部断言通过');
}
