/**
 * 边境传说 - 技能树界面
 * 展示战士/法师技能树，支持消耗技能点升级节点、装备主动技能到快捷栏
 */

import {
  DEFAULT_SKILL_TREES, SkillTreeConfig, SkillTreeNode,
  SKILL_DATABASE, PASSIVE_SKILL_DATABASE,
} from '../game/skills/SkillDatabase';
import { SkillTreeProgress } from '../game/skills/SkillTreeProgress';

/** 树节点图标（语义名 → emoji） */
const NODE_GLYPHS: Record<string, string> = {
  heart: '❤️',
  strength: '💪',
  tough: '🛡️',
  whirlwind: '🌀',
  shield: '🛡️',
  battle_cry: '📢',
  fury: '😡',
  ultimate: '⭐',
  arcane: '✨',
  fire_mastery: '🔥',
  mana_source: '🔮',
  fireball: '🔥',
  frost_nova: '❄️',
  arcane_mastery: '✨',
  meteor: '☄️',
};

const NODE_TYPE_LABELS: Record<SkillTreeNode['nodeType'], string> = {
  root: '核心',
  branch: '核心',
  passive: '被动',
  skill: '主动技能',
  reward: '终极奖励',
};

export interface SkillTreeUIHooks {
  getPlayerLevel: () => number;
  getBarSkills: () => string[];
  notify: (message: string) => void;
  /** 节点升级成功（用于同步技能等级） */
  onUpgrade: (node: SkillTreeNode, newLevel: number) => void;
  /** 把已解锁的主动技能放入快捷栏 */
  onEquipSkill: (skillId: string, slot: number) => void;
}

export class SkillTreeUI {
  private panel: HTMLElement | null;
  private tabs: HTMLElement | null;
  private nodesEl: HTMLElement | null;
  private linksEl: SVGElement | null;
  private detail: HTMLElement | null;
  private pointsEl: HTMLElement | null;
  private progress: SkillTreeProgress;
  private hooks: SkillTreeUIHooks;
  private treeIndex: number = 0;
  private selectedNodeId: string | null = null;
  private visible: boolean = false;

  constructor(progress: SkillTreeProgress, hooks: SkillTreeUIHooks) {
    this.progress = progress;
    this.hooks = hooks;
    this.panel = document.getElementById('skills-panel');
    this.tabs = document.getElementById('skill-tree-tabs');
    this.nodesEl = document.getElementById('skill-tree-nodes');
    this.linksEl = document.getElementById('skill-tree-links') as unknown as SVGElement | null;
    this.detail = document.getElementById('skill-node-detail');
    this.pointsEl = document.getElementById('skill-points');

    const closeBtn = document.getElementById('btn-skills-close');
    if (closeBtn) closeBtn.addEventListener('click', () => this.hide());

    const menuBtn = document.getElementById('btn-skills');
    if (menuBtn) {
      menuBtn.addEventListener('click', () => {
        document.getElementById('menu-overlay')?.classList.add('hidden');
        this.show();
      });
    }

    this.tabs?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest('[data-tree]') as HTMLElement | null;
      if (!btn || btn.dataset.tree === undefined) return;
      this.treeIndex = Number(btn.dataset.tree);
      this.selectedNodeId = null;
      this.render();
    });

    this.nodesEl?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest('[data-node]') as HTMLElement | null;
      if (!btn || !btn.dataset.node) return;
      this.selectedNodeId = btn.dataset.node;
      this.render();
    });

    this.nodesEl?.addEventListener('dblclick', (event) => {
      const btn = (event.target as HTMLElement).closest('[data-node]') as HTMLElement | null;
      if (!btn || !btn.dataset.node) return;
      this.selectedNodeId = btn.dataset.node;
      this.upgradeSelected();
    });

    this.detail?.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-upgrade]')) {
        this.upgradeSelected();
        return;
      }
      const equip = target.closest('[data-equip]') as HTMLElement | null;
      if (equip && equip.dataset.equip !== undefined) {
        this.equipSelected(Number(equip.dataset.equip));
      }
    });
  }

  public isVisible(): boolean { return this.visible; }

  public toggle(): void {
    if (this.visible) this.hide();
    else this.show();
  }

  public show(): void {
    if (!this.panel) return;
    this.visible = true;
    this.render();
    this.panel.classList.remove('hidden');
  }

  public hide(): void {
    if (!this.panel) return;
    this.visible = false;
    this.panel.classList.add('hidden');
  }

  private getTree(): SkillTreeConfig {
    return DEFAULT_SKILL_TREES[this.treeIndex] ?? DEFAULT_SKILL_TREES[0];
  }

  private nodeGlyph(node: SkillTreeNode): string {
    if (node.icon && NODE_GLYPHS[node.icon]) return NODE_GLYPHS[node.icon];
    if (node.nodeType === 'reward') return '⭐';
    if (node.nodeType === 'skill' && node.unlocksSkillId) {
      const skill = SKILL_DATABASE[node.unlocksSkillId];
      return skill?.icon === 'fireball' ? '🔥' : '✨';
    }
    return node.nodeType === 'passive' ? '🔹' : '⭐';
  }

  private nodeStatus(node: SkillTreeNode, playerLevel: number): 'learned' | 'available' | 'locked' {
    const level = this.progress.getNodeLevel(node.id);
    if (level > 0) return 'learned';
    if (this.progress.prerequisitesMet(node)) return 'available';
    return 'locked';
  }

  private upgradeSelected(): void {
    const node = this.selectedNodeId ? this.progress.getNode(this.selectedNodeId) : null;
    if (!node) return;
    const level = this.hooks.getPlayerLevel();
    const check = this.progress.canUpgrade(node, level);
    if (!check.ok) {
      this.hooks.notify(check.reason ?? '无法升级');
      return;
    }
    const next = this.progress.upgrade(node, level);
    if (next === null) return;
    this.hooks.onUpgrade(node, next);
    this.hooks.notify(`${node.name} 提升至 Lv.${next}`);
    this.render();
  }

  private equipSelected(slot: number): void {
    const node = this.selectedNodeId ? this.progress.getNode(this.selectedNodeId) : null;
    if (!node?.unlocksSkillId) return;
    if (this.progress.getNodeLevel(node.id) <= 0) {
      this.hooks.notify('请先解锁该技能');
      return;
    }
    const skill = SKILL_DATABASE[node.unlocksSkillId];
    this.hooks.onEquipSkill(node.unlocksSkillId, slot);
    this.hooks.notify(`已将 ${skill?.name ?? node.name} 装备到快捷栏 ${slot + 1}`);
    this.render();
  }

  public render(): void {
    const tree = this.getTree();
    const playerLevel = this.hooks.getPlayerLevel();
    const available = this.progress.getAvailablePoints(playerLevel);
    const spent = this.progress.getSpentPoints();

    if (this.pointsEl) {
      this.pointsEl.textContent = `可用技能点 ${available} · 已用 ${spent}`;
    }

    if (this.tabs) {
      this.tabs.innerHTML = DEFAULT_SKILL_TREES.map((t, i) =>
        `<button class="skill-tab${i === this.treeIndex ? ' active' : ''}" data-tree="${i}">`
        + `<span>${i === 0 ? '⚔️' : '✨'}</span>${t.name}</button>`
      ).join('');
    }

    if (this.linksEl) {
      const lines: string[] = [];
      for (const node of tree.nodes) {
        for (const preId of node.prerequisites ?? []) {
          const pre = tree.nodes.find((n) => n.id === preId);
          if (!pre?.position || !node.position) continue;
          const bothLearned = this.progress.getNodeLevel(pre.id) > 0
            && this.progress.getNodeLevel(node.id) > 0;
          const ready = this.progress.getNodeLevel(pre.id) > 0;
          const cls = bothLearned ? 'link-done' : (ready ? 'link-ready' : 'link-locked');
          lines.push(
            `<line class="${cls}" x1="${pre.position.x}" y1="${pre.position.y}"`
            + ` x2="${node.position.x}" y2="${node.position.y}" />`
          );
        }
      }
      this.linksEl.innerHTML = lines.join('');
    }

    if (this.nodesEl) {
      this.nodesEl.innerHTML = tree.nodes.map((node) => {
        const level = this.progress.getNodeLevel(node.id);
        const status = this.nodeStatus(node, playerLevel);
        const selected = node.id === this.selectedNodeId ? ' selected' : '';
        const pos = node.position ?? { x: 400, y: 50 };
        const levelText = node.maxLevel > 1 ? `${level}/${node.maxLevel}` : (level > 0 ? '已掌握' : '未解锁');
        return `<button class="skill-node ${status}${selected}" data-node="${node.id}"`
          + ` style="left:${(pos.x / 800) * 100}%;top:${(pos.y / 480) * 100}%">`
          + `<span class="skill-node-icon">${this.nodeGlyph(node)}</span>`
          + `<span class="skill-node-name">${node.name}</span>`
          + `<span class="skill-node-level">${levelText}</span>`
          + `</button>`;
      }).join('');
    }

    this.renderDetail(playerLevel);
  }

  private renderDetail(playerLevel: number): void {
    if (!this.detail) return;
    const tree = this.getTree();
    const node = this.selectedNodeId
      ? tree.nodes.find((n) => n.id === this.selectedNodeId)
      : null;
    if (!node) {
      this.detail.innerHTML = '<div class="inv-detail-empty">点击技能节点查看详情</div>';
      return;
    }

    const level = this.progress.getNodeLevel(node.id);
    const check = this.progress.canUpgrade(node, playerLevel);
    const isRoot = node.nodeType === 'branch' && (node.prerequisites?.length ?? 0) === 0;
    const prereqHtml = (node.prerequisites ?? []).map((id) => {
      const pre = tree.nodes.find((n) => n.id === id);
      const met = this.progress.getNodeLevel(id) > 0;
      return `<span class="prereq ${met ? 'met' : 'unmet'}">${met ? '✓' : '✗'} ${pre?.name ?? id}</span>`;
    }).join('');

    const skill = node.unlocksSkillId ? SKILL_DATABASE[node.unlocksSkillId] : undefined;
    const passive = node.unlocksPassiveId ? PASSIVE_SKILL_DATABASE[node.unlocksPassiveId] : undefined;
    const unlockDesc = skill?.description ?? passive?.description;

    const upgradeBtn = isRoot
      ? '<div class="skill-detail-note">核心节点已解锁</div>'
      : `<button class="inv-use-btn skill-upgrade-btn" data-upgrade ${check.ok ? '' : 'disabled'}>`
        + `${level >= node.maxLevel ? '已满级' : `升级 · 消耗 ${node.cost ?? 0} 点`}</button>`
        + (!check.ok && level < node.maxLevel
          ? `<div class="skill-detail-note">${check.reason ?? ''}</div>`
          : '');

    const barSkills = this.hooks.getBarSkills();
    const equipHtml = skill && level > 0
      ? '<div class="skill-equip-row"><span class="skill-equip-label">快捷栏</span>'
        + [0, 1, 2, 3].map((slot) =>
          `<button class="skill-slot-btn${barSkills[slot] === skill.id ? ' equipped' : ''}"`
          + ` data-equip="${slot}">${slot + 1}</button>`
        ).join('')
        + '</div>'
      : '';

    this.detail.innerHTML =
      `<div class="inv-detail-head">`
      + `<span class="inv-detail-icon">${this.nodeGlyph(node)}</span>`
      + `<div><div class="inv-detail-name">${node.name}</div>`
      + `<div class="inv-detail-meta"><span class="rarity-tag">${NODE_TYPE_LABELS[node.nodeType]}</span>`
      + `<span class="inv-detail-type">Lv.${level}/${node.maxLevel}</span></div></div></div>`
      + `<div class="inv-detail-desc">${node.description}</div>`
      + (unlockDesc ? `<div class="inv-detail-stats"><span>${skill ? '技能' : '被动'}：${unlockDesc}</span></div>` : '')
      + (prereqHtml ? `<div class="skill-prereq-row">前置：${prereqHtml}</div>` : '')
      + `<div class="skill-detail-actions">${upgradeBtn}${equipHtml}</div>`;
  }
}
