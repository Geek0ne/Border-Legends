/**
 * 边境传说 - 合成配方
 */

export interface RecipeIngredient {
  itemId: string;
  quantity: number;
}

export interface RecipeDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  ingredients: RecipeIngredient[];
  result: { itemId: string; quantity: number };
}

export const RECIPES: RecipeDef[] = [
  {
    id: 'craft_health_potion',
    name: '初级生命药水',
    icon: '🧪',
    description: '草药与月光花熬制的恢复药剂。',
    ingredients: [
      { itemId: 'herb', quantity: 2 },
      { itemId: 'moonflower', quantity: 1 },
    ],
    result: { itemId: 'small_health_potion', quantity: 1 },
  },
  {
    id: 'craft_mana_potion',
    name: '初级魔力药水',
    icon: '🔮',
    description: '月光花提炼的魔力补充剂。',
    ingredients: [
      { itemId: 'herb', quantity: 1 },
      { itemId: 'moonflower', quantity: 2 },
    ],
    result: { itemId: 'small_mana_potion', quantity: 1 },
  },
  {
    id: 'craft_iron_helm',
    name: '铁盔',
    icon: '⛑️',
    description: '用铁矿锻造的护具，提升生存能力。',
    ingredients: [
      { itemId: 'iron_ore', quantity: 3 },
    ],
    result: { itemId: 'iron_helm', quantity: 1 },
  },
];

export const RECIPE_MAP: Record<string, RecipeDef> = {};
for (const recipe of RECIPES) RECIPE_MAP[recipe.id] = recipe;
