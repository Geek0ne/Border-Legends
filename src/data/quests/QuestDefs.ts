/**
 * 边境传说 - 任务数据定义（已适配新类型）
 */

import { Quest, QuestType, QuestStage, QuestObjectiveType, QuestRequirements, QuestRewards, QuestStageData } from '../../types';

// ==================== 主线任务 ====================

const makeRequirements = (level: number, items: string[]): QuestRequirements => ({ level, items });

const makeRewards = (xp: number, gold: number, items: string[]): QuestRewards => ({ experience: xp, gold, items });

const mainCh1Stages: QuestStageData[] = [
  {
    stage: QuestStage.TALK,
    description: '与村长对话',
    objective: { type: QuestObjectiveType.TALK, npcId: 'village_chief', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.EXPLORATION,
    description: '前往废弃矿洞入口',
    objective: { type: QuestObjectiveType.TRAVEL, locationId: 'mine_entrance', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.COMBAT,
    description: '消灭矿洞中的骷髅兵（0/5）',
    objective: { type: QuestObjectiveType.KILL, targetId: 'skeleton', targetCount: 5, currentCount: 0 },
  },
  {
    stage: QuestStage.EXPLORATION,
    description: '在矿洞中找到矿洞日志',
    objective: { type: QuestObjectiveType.FIND, targetId: 'mine_log', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.TALK,
    description: '返回村庄向村长报告',
    objective: { type: QuestObjectiveType.TALK, npcId: 'village_chief', targetCount: 1, currentCount: 0 },
  },
];

export const MAIN_QUEST_CHAPTER1_START: Quest = {
  id: 'main_ch1_start',
  title: '边境的召唤',
  type: QuestType.MAIN,
  chapter: 1,
  description: '边境小镇传来消息，附近的村落出现了不明生物的袭击。村长希望你能前去调查。',
  stages: mainCh1Stages,
  requirements: makeRequirements(1, []),
  rewards: makeRewards(100, 50, ['iron_sword', 'small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

const mainCh1EndStages: QuestStageData[] = [
  {
    stage: QuestStage.EXPLORATION,
    description: '深入矿洞底层',
    objective: { type: QuestObjectiveType.TRAVEL, locationId: 'mine_bottom', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.COMBAT,
    description: '击败骷髅骑士（0/1）',
    objective: { type: QuestObjectiveType.KILL, targetId: 'elite_skeleton_knight', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.TALK,
    description: '返回村庄报告',
    objective: { type: QuestObjectiveType.TALK, npcId: 'village_chief', targetCount: 1, currentCount: 0 },
  },
];

export const MAIN_QUEST_CHAPTER1_END: Quest = {
  id: 'main_ch1_end',
  title: '矿洞深处的秘密',
  type: QuestType.MAIN,
  chapter: 1,
  description: '矿洞深处似乎有什么东西在召唤着你。你需要深入探索，揭开矿洞的秘密。',
  stages: mainCh1EndStages,
  requirements: makeRequirements(5, ['bone_shard']),
  rewards: makeRewards(500, 200, ['knight_sword', 'knight_shield', 'rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

// ==================== 支线任务 ====================

const sideWolfHuntStages: QuestStageData[] = [
  {
    stage: QuestStage.COMBAT,
    description: '击杀灰狼（0/10）',
    objective: { type: QuestObjectiveType.KILL, targetId: 'wolf', targetCount: 10, currentCount: 0 },
  },
  {
    stage: QuestStage.EXPLORATION,
    description: '在狼穴发现狼王',
    objective: { type: QuestObjectiveType.TRAVEL, locationId: 'wolf_nest', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.COMBAT,
    description: '击败狼王（0/1）',
    objective: { type: QuestObjectiveType.KILL, targetId: 'wolf_alpha', targetCount: 1, currentCount: 0 },
  },
  {
    stage: QuestStage.TALK,
    description: '向猎人公会回报',
    objective: { type: QuestObjectiveType.TALK, npcId: 'hunter_guild_leader', targetCount: 1, currentCount: 0 },
  },
];

export const SIDE_QUEST_WOLF_HUNT: Quest = {
  id: 'side_wolf_hunt',
  title: '狼群之患',
  type: QuestType.SIDE,
  chapter: 1,
  description: '附近的狼群越来越频繁地袭击放牧的村民，猎人公会委托你清理狼群。',
  stages: sideWolfHuntStages,
  requirements: makeRequirements(3, []),
  rewards: makeRewards(300, 150, ['alpha_collar', 'thick_pelt']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

const sidePotionStages: QuestStageData[] = [
  {
    stage: QuestStage.COMBAT,
    description: '收集史莱姆凝胶（0/5）',
    objective: { type: QuestObjectiveType.COLLECT, targetId: 'slime_gel', targetCount: 5, currentCount: 0 },
  },
  {
    stage: QuestStage.EXPLORATION,
    description: '收集铁矿（0/3）',
    objective: { type: QuestObjectiveType.COLLECT, targetId: 'iron_ore', targetCount: 3, currentCount: 0 },
  },
  {
    stage: QuestStage.TALK,
    description: '将材料交给药剂师',
    objective: { type: QuestObjectiveType.TALK, npcId: 'alchemist', targetCount: 1, currentCount: 0 },
  },
];

export const SIDE_QUEST_POTION_MATERIALS: Quest = {
  id: 'side_potion_materials',
  title: '药水材料收集',
  type: QuestType.SIDE,
  chapter: 1,
  description: '药剂师需要一些史莱姆凝胶和铁矿来制作药水。',
  stages: sidePotionStages,
  requirements: makeRequirements(1, []),
  rewards: makeRewards(150, 80, ['small_health_potion', 'small_health_potion', 'small_mana_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

// ==================== 日常任务 ====================

export const DAILY_QUEST_SLIME_CLEAN: Quest = {
  id: 'daily_slime_clean',
  title: '史莱姆清理（每日）',
  type: QuestType.DAILY,
  chapter: 1,
  description: '清除村庄附近的史莱姆（0/5）',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击杀史莱姆（0/5）',
      objective: { type: QuestObjectiveType.KILL, targetId: 'slime', targetCount: 5, currentCount: 0 },
    },
    {
      stage: QuestStage.TALK,
      description: '向村长汇报',
      objective: { type: QuestObjectiveType.TALK, npcId: 'village_chief', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(50, 20, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: true,
};

export const DAILY_QUEST_EXPLORATION: Quest = {
  id: 'daily_exploration',
  title: '边境探索（每日）',
  type: QuestType.DAILY,
  chapter: 1,
  description: '探索边境区域的三个地点',
  stages: [
    {
      stage: QuestStage.EXPLORATION,
      description: '探索矿洞入口',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'mine_entrance', targetCount: 1, currentCount: 0 },
    },
    {
      stage: QuestStage.EXPLORATION,
      description: '探索狼穴',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'wolf_nest', targetCount: 1, currentCount: 0 },
    },
    {
      stage: QuestStage.EXPLORATION,
      description: '探索史莱姆沼泽',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'slime_swamp', targetCount: 1, currentCount: 0 },
    },
    {
      stage: QuestStage.TALK,
      description: '向探险家汇报',
      objective: { type: QuestObjectiveType.TALK, npcId: 'explorer', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(5, []),
  rewards: makeRewards(100, 40, ['large_health_potion', 'rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: true,
};

// ==================== 第一关：山地关口任务链 ====================

/**
 * 山地关卡主线（5 个任务，顺序推进）
 * 目标全部由运行时事件驱动：到达地点 / 击杀怪物 / 采集资源 / 击杀 BOSS
 */
export const MOUNTAIN_QUEST_CAMP: Quest = {
  id: 'mt_camp',
  title: '抵达山地营地',
  type: QuestType.MAIN,
  chapter: 1,
  description: '山道上的营地是探险者的落脚点，先去石碑前确认方位。',
  stages: [
    {
      stage: QuestStage.EXPLORATION,
      description: '走到营地石碑前',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'mountain_camp', targetCount: 1, currentCount: 0 },
    },
    {
      stage: QuestStage.TALK,
      description: '向营地斥候报到',
      objective: { type: QuestObjectiveType.TALK, npcId: 'camp_scout', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(40, 10, []),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const MOUNTAIN_QUEST_WOLVES: Quest = {
  id: 'mt_wolves',
  title: '清剿灰狼',
  type: QuestType.MAIN,
  chapter: 1,
  description: '狼群切断了营地与外界的补给线，先把它们赶出山道。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击杀灰狼',
      objective: { type: QuestObjectiveType.KILL, targetId: 'wolf', targetCount: 3, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(80, 30, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const MOUNTAIN_QUEST_ORE: Quest = {
  id: 'mt_ore',
  title: '修复装备的铁矿',
  type: QuestType.MAIN,
  chapter: 1,
  description: '营地的铁匠需要铁矿修补镐头，山道旁的矿脉可以采集。',
  stages: [
    {
      stage: QuestStage.COLLECTION,
      description: '采集铁矿',
      objective: { type: QuestObjectiveType.COLLECT, itemId: 'iron_ore', targetCount: 3, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(100, 40, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const MOUNTAIN_QUEST_SKELETONS: Quest = {
  id: 'mt_skeletons',
  title: '肃清骷髅前哨',
  type: QuestType.MAIN,
  chapter: 1,
  description: '骷髅兵在前哨集结，它们正把守通往高地的唯一隘口。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击杀骷髅兵',
      objective: { type: QuestObjectiveType.KILL, targetId: 'skeleton', targetCount: 4, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(2, []),
  rewards: makeRewards(150, 60, ['iron_helm']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const MOUNTAIN_QUEST_BOSS: Quest = {
  id: 'mt_boss',
  title: '讨伐岩巨人',
  type: QuestType.MAIN,
  chapter: 1,
  description: '东北高地的岩巨人苏醒了，它就是山道塌方的元凶。终结它。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击败岩巨人',
      objective: { type: QuestObjectiveType.KILL, targetId: 'rock_giant', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(3, []),
  rewards: makeRewards(600, 300, ['knight_sword', 'rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const MOUNTAIN_QUEST_CHAIN: Quest[] = [
  MOUNTAIN_QUEST_CAMP,
  MOUNTAIN_QUEST_WOLVES,
  MOUNTAIN_QUEST_ORE,
  MOUNTAIN_QUEST_SKELETONS,
  MOUNTAIN_QUEST_BOSS,
];

export const MOUNTAIN_QUEST_CHAIN_IDS: string[] = MOUNTAIN_QUEST_CHAIN.map((q) => q.id);

// ==================== 第二关：翡翠丛林任务链 ====================

export const JUNGLE_QUEST_ARRIVE: Quest = {
  id: 'jg_arrive',
  title: '深入翡翠丛林',
  type: QuestType.MAIN,
  chapter: 2,
  description: '丛林边缘的遗迹营地是第二处落脚点，先摸清周围的环境。',
  stages: [
    {
      stage: QuestStage.EXPLORATION,
      description: '抵达遗迹营地',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'jungle_ruins', targetCount: 1, currentCount: 0 },
    },
    {
      stage: QuestStage.TALK,
      description: '向丛林守望者报到',
      objective: { type: QuestObjectiveType.TALK, npcId: 'jungle_warden', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(60, 20, []),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const JUNGLE_QUEST_SCORPIONS: Quest = {
  id: 'jg_scorpions',
  title: '毒雾中的毒蝎',
  type: QuestType.MAIN,
  chapter: 2,
  description: '丛林的毒雾让毒蝎变得暴躁，它们正盘踞在通往深处的路上。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击杀毒蝎',
      objective: { type: QuestObjectiveType.KILL, targetId: 'jungle_scorpion', targetCount: 4, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(3, []),
  rewards: makeRewards(140, 50, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const JUNGLE_QUEST_MOONFLOWER: Quest = {
  id: 'jg_moonflower',
  title: '月光花与解药',
  type: QuestType.MAIN,
  chapter: 2,
  description: '守望者需要月光花配制止毒药剂，这种花只在遗迹附近发光。',
  stages: [
    {
      stage: QuestStage.COLLECTION,
      description: '采集月光花',
      objective: { type: QuestObjectiveType.COLLECT, itemId: 'moonflower', targetCount: 3, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(3, []),
  rewards: makeRewards(180, 70, ['large_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const JUNGLE_QUEST_GUARD: Quest = {
  id: 'jg_guard',
  title: '藤甲守卫',
  type: QuestType.MAIN,
  chapter: 2,
  description: '遗迹深处的藤甲守卫守护着通往树灵祭坛的入口，必须击破它。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击败藤甲守卫',
      objective: { type: QuestObjectiveType.KILL, targetId: 'jungle_guard', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(4, []),
  rewards: makeRewards(260, 110, ['rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const JUNGLE_QUEST_TREANT: Quest = {
  id: 'jg_treant',
  title: '苏醒的远古树灵',
  type: QuestType.MAIN,
  chapter: 2,
  description: '树灵祭坛的封印松动了，远古树灵正在苏醒，终结这场腐化。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击败远古树灵',
      objective: { type: QuestObjectiveType.KILL, targetId: 'ancient_treant', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(5, []),
  rewards: makeRewards(900, 500, ['knight_sword', 'rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const JUNGLE_QUEST_CHAIN: Quest[] = [
  JUNGLE_QUEST_ARRIVE,
  JUNGLE_QUEST_SCORPIONS,
  JUNGLE_QUEST_MOONFLOWER,
  JUNGLE_QUEST_GUARD,
  JUNGLE_QUEST_TREANT,
];

export const JUNGLE_QUEST_CHAIN_IDS: string[] = JUNGLE_QUEST_CHAIN.map((q) => q.id);

// ==================== 第三关：城市废墟任务链 ====================

export const CITY_QUEST_ARRIVE: Quest = {
  id: 'ct_arrive',
  title: '踏入城市废墟',
  type: QuestType.MAIN,
  chapter: 3,
  description: '霓虹在废墟间闪烁，先找到广场上的幸存者营地。',
  stages: [
    {
      stage: QuestStage.EXPLORATION,
      description: '抵达废墟广场',
      objective: { type: QuestObjectiveType.TRAVEL, locationId: 'ruined_plaza', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(80, 30, []),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_REPORT: Quest = {
  id: 'ct_report',
  title: '幸存者的请求',
  type: QuestType.MAIN,
  chapter: 3,
  description: '广场上的幸存者掌握着暗影领主的线索，去和他谈谈。',
  stages: [
    {
      stage: QuestStage.TALK,
      description: '与城市幸存者交谈',
      objective: { type: QuestObjectiveType.TALK, npcId: 'city_survivor', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(1, []),
  rewards: makeRewards(100, 40, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_MECHS: Quest = {
  id: 'ct_mechs',
  title: '失控的机械守卫',
  type: QuestType.MAIN,
  chapter: 3,
  description: '巡逻的机械守卫会把一切活物当作入侵者，先清理出一条通路。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '摧毁机械守卫',
      objective: { type: QuestObjectiveType.KILL, targetId: 'mech_guard', targetCount: 4, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(5, []),
  rewards: makeRewards(220, 90, ['small_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_CORES: Quest = {
  id: 'ct_cores',
  title: '能量核心',
  type: QuestType.MAIN,
  chapter: 3,
  description: '幸存者需要能量核心重启防御屏障，它们散落在高处的平台上。',
  stages: [
    {
      stage: QuestStage.COLLECTION,
      description: '收集能量核心',
      objective: { type: QuestObjectiveType.COLLECT, itemId: 'energy_core', targetCount: 3, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(5, []),
  rewards: makeRewards(260, 110, ['large_health_potion']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_PHANTOMS: Quest = {
  id: 'ct_phantoms',
  title: '霓虹下的幻影',
  type: QuestType.MAIN,
  chapter: 3,
  description: '暗影领主用幻影封锁了通往塔顶的街道，驱散它们。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '驱散幻影',
      objective: { type: QuestObjectiveType.KILL, targetId: 'phantom', targetCount: 3, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(6, []),
  rewards: makeRewards(320, 140, ['rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_BOSS: Quest = {
  id: 'ct_boss',
  title: '暗影领主',
  type: QuestType.MAIN,
  chapter: 3,
  description: '废墟塔顶，暗影领主正在等待最后一位挑战者。终结这一切。',
  stages: [
    {
      stage: QuestStage.COMBAT,
      description: '击败暗影领主',
      objective: { type: QuestObjectiveType.KILL, targetId: 'shadow_lord', targetCount: 1, currentCount: 0 },
    },
  ],
  requirements: makeRequirements(7, []),
  rewards: makeRewards(1200, 600, ['knight_sword', 'rare_gem']),
  stage: 0,
  isCompleted: false,
  isActive: false,
  isDaily: false,
};

export const CITY_QUEST_CHAIN: Quest[] = [
  CITY_QUEST_ARRIVE,
  CITY_QUEST_REPORT,
  CITY_QUEST_MECHS,
  CITY_QUEST_CORES,
  CITY_QUEST_PHANTOMS,
  CITY_QUEST_BOSS,
];

export const CITY_QUEST_CHAIN_IDS: string[] = CITY_QUEST_CHAIN.map((q) => q.id);

// ==================== 任务汇总 ====================

export const MAIN_QUESTS: Quest[] = [MAIN_QUEST_CHAPTER1_START, MAIN_QUEST_CHAPTER1_END];
export const SIDE_QUESTS: Quest[] = [SIDE_QUEST_WOLF_HUNT, SIDE_QUEST_POTION_MATERIALS];
export const DAILY_QUESTS: Quest[] = [DAILY_QUEST_SLIME_CLEAN, DAILY_QUEST_EXPLORATION];

export const ALL_QUESTS: Quest[] = [
  ...MAIN_QUESTS,
  ...SIDE_QUESTS,
  ...DAILY_QUESTS,
  ...MOUNTAIN_QUEST_CHAIN,
  ...JUNGLE_QUEST_CHAIN,
  ...CITY_QUEST_CHAIN,
];

export const QUEST_MAP: Record<string, Quest> = {};
for (const quest of ALL_QUESTS) {
  QUEST_MAP[quest.id] = quest;
}
