/**
 * 边境传说 - NPC 数据定义
 */

export interface NPCDef {
  id: string;
  name: string;
  dialogue: string[];
  icon?: string;
  position: { x: number; y: number; z: number };
  quests?: string[];
  shopItems?: string[];
}

export const NPC_CHIEF: NPCDef = {
  id: 'village_chief',
  name: '村长',
  icon: '/assets/icons/npc_chief.png',
  position: { x: 0, y: 0, z: -5 },
  dialogue: [
    '欢迎来到边境小镇，年轻人。',
    '最近矿洞里的骷髅越来越多了，你能去看看吗？',
    '注意安全，不要深入太多。',
  ],
  quests: ['main_ch1_start', 'daily_exploration'],
};

export const NPC_ALCHEMIST: NPCDef = {
  id: 'alchemist',
  name: '药剂师',
  icon: '/assets/icons/npc_alchemist.png',
  position: { x: 3, y: 0, z: -3 },
  dialogue: [
    '哦，需要一些药水吗？',
    '你可以帮我收集史莱姆凝胶和铁矿。',
  ],
  shopItems: ['small_health_potion', 'small_mana_potion'],
  quests: ['side_potion_materials'],
};

export const NPC_HUNTER: NPCDef = {
  id: 'hunter_guild_leader',
  name: '猎人公会会长',
  icon: '/assets/icons/npc_hunter.png',
  position: { x: -3, y: 0, z: -3 },
  dialogue: [
    '狼群越来越猖狂了。',
    '我需要你帮我去清理狼穴。',
  ],
  quests: ['side_wolf_hunt'],
};

export const NPC_EXPLORER: NPCDef = {
  id: 'explorer',
  name: '探险家',
  icon: '/assets/icons/npc_explorer.png',
  position: { x: 6, y: 0, z: -2 },
  dialogue: [
    '边境有很多未知的秘密，你想探索吗？',
  ],
  quests: ['daily_exploration'],
};

// ==================== 第一关：山地营地 ====================

export const NPC_CAMP_SCOUT: NPCDef = {
  id: 'camp_scout',
  name: '营地斥候',
  icon: '/assets/icons/npc_scout.png',
  position: { x: 2.2, y: 0, z: -2.6 },
  dialogue: [
    '你终于来了，探险者。山道最近很不太平。',
    '狼群切断了补给线，东北高地的岩巨人也被惊醒了。',
    '先去清掉营地附近的灰狼，再顺着矿脉收集些铁矿回来。',
  ],
  quests: ['mt_camp', 'mt_wolves', 'mt_ore', 'mt_skeletons', 'mt_boss'],
};

export const NPC_CAMP_SMITH: NPCDef = {
  id: 'camp_smith',
  name: '营地铁匠',
  icon: '/assets/icons/npc_smith.png',
  position: { x: -3.6, y: 0, z: -4 },
  dialogue: [
    '铁锤敲了半辈子，还是头一回见山道塌成这样。',
    '要是你能带回铁矿，我就能把大家的装备修一修。',
    '岩巨人的岩心可是好材料……前提是你打得过它。',
  ],
  shopItems: ['small_health_potion'],
};

// ==================== 第二关：翡翠丛林 ====================

export const NPC_JUNGLE_WARDEN: NPCDef = {
  id: 'jungle_warden',
  name: '丛林守望者',
  icon: '/assets/icons/npc_warden.png',
  position: { x: 2.2, y: 0, z: -2.6 },
  dialogue: [
    '穿过山道就是翡翠丛林，这里的雾气有毒，别久留。',
    '毒蝎被腐化的树灵驱使，正在袭击遗迹营地。',
    '先清掉毒蝎，再帮我采些月光花——解药快用完了。',
  ],
  quests: ['jg_arrive', 'jg_scorpions', 'jg_moonflower', 'jg_guard', 'jg_treant'],
};

export const NPC_JUNGLE_HERBALIST: NPCDef = {
  id: 'jungle_herbalist',
  name: '丛林采药人',
  icon: '/assets/icons/npc_herbalist.png',
  position: { x: -3.4, y: 0, z: -3.8 },
  dialogue: [
    '月光花只在夜里发亮，沿着遗迹的石柱找就能看到。',
    '别靠近祭坛，那棵老树……它在呼吸。',
  ],
  shopItems: ['small_health_potion', 'small_mana_potion'],
};

// ==================== 第三关：城市废墟 ====================

export const NPC_CITY_SURVIVOR: NPCDef = {
  id: 'city_survivor',
  name: '城市幸存者',
  icon: '/assets/icons/npc_survivor.png',
  position: { x: 2.2, y: 0, z: -2.6 },
  dialogue: [
    '别站在广场中央，那些机械守卫会把你当成目标。',
    '能量核心散落在高处的平台上，跳上去把它们带回来。',
    '塔顶的暗影领主……它曾经是这座城市的守护者。',
  ],
  quests: ['ct_arrive', 'ct_report', 'ct_mechs', 'ct_cores', 'ct_phantoms', 'ct_boss'],
};

export const ALL_NPCS: NPCDef[] = [
  NPC_CHIEF, NPC_ALCHEMIST, NPC_HUNTER, NPC_EXPLORER,
  NPC_CAMP_SCOUT, NPC_CAMP_SMITH,
  NPC_JUNGLE_WARDEN, NPC_JUNGLE_HERBALIST,
  NPC_CITY_SURVIVOR,
];
export const NPC_MAP: Record<string, NPCDef> = {};
for (const npc of ALL_NPCS) NPC_MAP[npc.id] = npc;
