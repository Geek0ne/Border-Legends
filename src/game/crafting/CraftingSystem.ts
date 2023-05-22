/**
 * 边境传说 - 合成系统
 * 校验材料、扣除材料并产出成品
 */

import { InventorySystem } from '../../systems/InventorySystem';
import { RecipeDef, RECIPES, RECIPE_MAP } from '../../data/crafting/RecipeDefs';

export interface CraftResult {
  success: boolean;
  message: string;
  recipeId?: string;
}

export interface MissingMaterial {
  itemId: string;
  need: number;
  have: number;
}

export class CraftingSystem {
  private inventory: InventorySystem;

  constructor(inventory: InventorySystem) {
    this.inventory = inventory;
  }

  public getRecipes(): RecipeDef[] {
    return RECIPES;
  }

  public getRecipe(id: string): RecipeDef | undefined {
    return RECIPE_MAP[id];
  }

  /** 缺失材料（含已有数量） */
  public getMissing(recipe: RecipeDef): MissingMaterial[] {
    return recipe.ingredients.map((ing) => ({
      itemId: ing.itemId,
      need: ing.quantity,
      have: this.inventory.getItemQuantity(ing.itemId),
    }));
  }

  public canCraft(recipeId: string): boolean {
    const recipe = RECIPE_MAP[recipeId];
    if (!recipe) return false;
    return recipe.ingredients.every((ing) => this.inventory.hasItem(ing.itemId, ing.quantity));
  }

  /** 合成：材料不足或背包满时失败且不扣材料 */
  public craft(recipeId: string): CraftResult {
    const recipe = RECIPE_MAP[recipeId];
    if (!recipe) return { success: false, message: '配方不存在' };

    const missing = recipe.ingredients.filter((ing) => !this.inventory.hasItem(ing.itemId, ing.quantity));
    if (missing.length > 0) {
      return { success: false, message: '材料不足: ' + recipe.name };
    }

    // 先产物再扣材料，避免背包满时材料被吞
    const added = this.inventory.addItem(recipe.result.itemId, recipe.result.quantity);
    if (!added) {
      return { success: false, message: '背包已满，无法合成' };
    }
    for (const ing of recipe.ingredients) {
      this.inventory.removeItem(ing.itemId, ing.quantity);
    }
    return { success: true, message: '合成成功: ' + recipe.name, recipeId };
  }
}
