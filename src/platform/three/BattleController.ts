import { type BattleState, type LevelDef, type Position, type BattleEvent, type ContentRegistry } from '@core/index';
import { BattleSession, type BattleSessionHooks, type SessionHost, type ViewModel, type ApplyOpts, type UnitStatPatch } from '../../interaction';
import { DomHud, type HudEls } from '../pixi/DomHud';
import { unitPortraitUrls } from '../shared/HudAssets';
import { BattleScene } from './BattleScene';
import { cellWorld, worldCell } from './coordinates';
import { planCast } from './SkillEffects';

/** Three.js is an event-driven presentation adapter; battle rules remain in BattleSession. */
export class BattleController {
  private session?: BattleSession;
  private hud: DomHud;
  private epoch = 0;
  private campaign = false;
  private abort = new AbortController();
  private menuAnchor?: Position;
  private pointer?: { x: number; y: number; id: number; dragged: boolean };
  private pointers = new Set<number>();
  private lastHover = '';
  private currentVm?: ViewModel;

  constructor(private registry: ContentRegistry, readonly stage: BattleScene, private els: HudEls) {
    this.hud = new DomHud(els, {
      selectSkill: (id) => this.session?.selectSkill(id), selectItem: (id) => this.session?.selectItem(id),
      undoMove: () => this.session?.undoMove(), endTurn: () => this.session?.endActiveUnit(),
      rest: () => this.session?.rest(), openLoadout: () => this.session?.openLoadout(),
      confirm: () => void this.session?.confirm(), cancel: () => this.session?.cancel(),
      restart: () => { const level = this.level; if (level) this.load(level); },
    }, (menu, anchor) => { this.menuAnchor = anchor; this.positionMenu(menu, anchor); });
    this.bindInput();
    stage.onFrame = () => {
      if (this.menuAnchor && this.els.menu.style.display !== 'none') this.positionMenu(this.els.menu, this.menuAnchor);
    };
  }
  private level?: LevelDef;
  get state(): BattleState { return this.session!.getState(); }
  get viewModel(): ViewModel | undefined { return this.currentVm; }
  load(level: LevelDef): void { this.start(level, false); }
  loadCampaignBattle(state: BattleState, level: LevelDef, hooks: Omit<BattleSessionHooks, 'buildState'>): void {
    this.start(level, true, { buildState: () => state, ...hooks });
  }
  private start(level: LevelDef, campaign: boolean, hooks: BattleSessionHooks = {}): void {
    const epoch = ++this.epoch;
    this.level = level; this.campaign = campaign; this.currentVm = undefined; this.lastHover = '';
    // Detached sessions may finish a pending promise, but cannot paint or advance the new campaign.
    const guardedHooks: BattleSessionHooks = { ...hooks };
    if (hooks.onItemConsumed) guardedHooks.onItemConsumed = (id) => { if (epoch === this.epoch) hooks.onItemConsumed!(id); };
    if (hooks.onOpenLoadout) guardedHooks.onOpenLoadout = () => { if (epoch === this.epoch) hooks.onOpenLoadout!(); };
    if (hooks.onEnd) guardedHooks.onEnd = (...args) => { if (epoch === this.epoch) hooks.onEnd!(...args); };
    const host: SessionHost = {
      animates: true,
      setupLevel: (def, state) => {
        if (epoch !== this.epoch) return;
        this.stage.setup(def, state);
        document.getElementById('level-name')!.textContent = def.name;
        document.getElementById('level-number')!.textContent = `CHAPTER ${def.id.slice(-3)}`;
      },
      render: (vm) => { if (epoch === this.epoch) this.render(vm); },
      applyEvents: (events, opts, state) => epoch === this.epoch ? this.applyEvents(events, opts, state, epoch) : undefined,
      delay: async (sec) => { if (epoch === this.epoch) await this.stage.timeline.animate(sec); },
      log: (msg) => { if (epoch === this.epoch) this.hud.log(msg); },
      clearLog: () => { if (epoch === this.epoch) this.hud.clearLog(); },
    };
    this.session = new BattleSession(this.registry, host, guardedHooks);
    this.session.load(level);
  }
  updateUnitStats(patches: UnitStatPatch[]): void { this.session?.applyStatPatches(patches); }
  tapCell(p: Position): void { this.session?.tapCell(p); }
  selectSkill(id: string): void { this.session?.selectSkill(id); }
  confirm(): void { void this.session?.confirm(); }
  undoMove(): void { this.session?.undoMove(); }
  endActiveUnit(): void { this.session?.endActiveUnit(); }
  suspend(): void {
    ++this.epoch; this.stage.timeline.cancel(); this.session = undefined; this.currentVm = undefined;
    this.els.menu.style.display = 'none'; this.els.confirmBar.style.display = 'none';
    this.stage.showOverlay({});
  }
  private render(vm: ViewModel): void {
    this.currentVm = vm;
    this.stage.showOverlay(vm.overlay);
    if (!vm.busy) this.stage.sync(vm.state);
    this.hud.render(this.campaign && vm.banner ? { ...vm, banner: null } : vm);
    const active = vm.state.units.find((u) => u.instanceId === vm.state.activeUnitId);
    const portrait = document.getElementById('active-portrait') as HTMLImageElement;
    portrait.hidden = !active;
    if (active && portrait.dataset.role !== active.defId) {
      portrait.src = unitPortraitUrls[active.defId as keyof typeof unitPortraitUrls];
      portrait.dataset.role = active.defId;
    }
    document.getElementById('active-name')!.textContent = active?.name ?? '战斗结束';
    document.getElementById('active-status')!.textContent = active ? (active.faction === 'player' ? '我方' : '敌方') + ' · 生命 ' + active.hp + ' / ' + active.maxHp : '';
    document.getElementById('alive-count')!.textContent = `${vm.state.units.filter((u) => u.faction === 'enemy' && u.hp > 0).length} 名敌军`;
  }
  private async applyEvents(events: BattleEvent[], opts: ApplyOpts, state: BattleState, epoch: number): Promise<void> {
    if (opts.resetActor) this.stage.actors.get(opts.resetActor.id)?.root.position.copy(cellWorld(opts.resetActor.fromPos));
    const tails: Promise<void>[] = [];
    for (let i = 0; i < events.length; i++) {
      if (epoch !== this.epoch) return;
      const event = events[i];
      if (event.type === 'skill_cast') {
        const caster = this.stage.actors.get(event.casterId);
        if (!caster) continue;
        const from = worldCell(caster.root.position);
        const cast = planCast(this.registry, state.board, event.skillId, from, event.targetCell ?? from);
        if (!await this.stage.effects.release(caster, cast) || epoch !== this.epoch) return;
        tails.push(this.stage.effects.impact(cast));
        await this.stage.timeline.animate(.095);
        continue;
      }
      // Simultaneous targets react together. Never reorder a second hit on the same unit or a terrain trigger.
      const batch = [event];
      if (event.type === 'unit_damaged' || event.type === 'unit_displaced') {
        const seen = new Set([event.unitId]);
        while (i + 1 < events.length) {
          const next = events[i+1];
          if (next.type !== event.type || seen.has(next.unitId)) break;
          seen.add(next.unitId); batch.push(next); i++;
        }
      }
      await Promise.all(batch.map(e => this.event(e, epoch)));
    }
    await Promise.all(tails);
    if (epoch === this.epoch) this.stage.sync(state);
  }
  private async event(event: BattleEvent, epoch: number): Promise<void> {
    const stage = this.stage;
    const actor = 'unitId' in event && event.unitId ? stage.actors.get(event.unitId) : undefined;
    switch (event.type) {
      case 'unit_moved': {
        if (!actor) return;
        actor.play('walk');
        for (let i = 1; i < event.path.length; i++) {
          if (epoch !== this.epoch) return;
          const from = cellWorld(event.path[i - 1]), to = cellWorld(event.path[i]);
          actor.face(to);
          stage.effects.footDust(from);
          await stage.timeline.animate(0.26, (t) => actor.root.position.lerpVectors(from, to, t));
        }
        stage.effects.footDust(actor.root.position);
        actor.play('idle'); return;
      }
      case 'unit_displaced': {
        if (!actor) return;
        const from = actor.root.position.clone(), to = cellWorld(event.to);
        actor.play(event.reason === 'swap' ? 'cast' : 'hit');
        stage.effects.footDust(from);
        await stage.timeline.animate(0.34, (t) => {
          const swap = event.reason === 'swap';
          const u = swap ? t*t*(3-2*t) : 1 - (1 - t) ** 3;
          actor.root.position.lerpVectors(from, to, u);
          const arc = Math.sin(t * Math.PI);
          if (swap) {
            const dx = to.x-from.x, dz = to.z-from.z, length = Math.hypot(dx, dz) || 1;
            actor.root.position.x += arc*.52*dz/length;
            actor.root.position.z -= arc*.52*dx/length;
          }
          actor.root.position.y += arc * (swap ? .46 : .16);
        }); stage.effects.footDust(actor.root.position); actor.play('idle'); return;
      }
      case 'unit_damaged': case 'collision_damage': case 'unit_healed': {
        if (!actor) return;
        const heal = event.type === 'unit_healed';
        actor.setHp(event.hpAfter); if (!heal) actor.play('hit');
        stage.effects.hitBurst(actor.root.position, heal);
        stage.float(actor.root.position, `${heal ? '+' : '−'}${event.amount}`, heal ? '#91eabd' : '#ffe0a4');
        await stage.timeline.animate(0.28, (t) => actor.flash(t, heal));
        actor.play('idle'); return;
      }
      case 'unit_died':
        if (actor) { const duration = actor.die(); stage.effects.footDust(actor.root.position, 0xb7a996, 10); await stage.timeline.animate(Math.min(duration, 1.2)); stage.effects.footDust(actor.root.position, 0xb7a996, 13); actor.root.visible = false; }
        return;
      case 'obstacle_destroyed': stage.destroyObstacle(event.position); await stage.effects.debris(cellWorld(event.position), 0xc9ac81, true); return;
      case 'terrain_triggered': await stage.effects.debris(cellWorld(event.position), event.terrainType === 'fire' ? 0xff833b : 0xc291f2); return;
      case 'unit_status_applied': if (actor) stage.float(actor.root.position, { burn: '燃烧', stun: '眩晕', vulnerable: '破防' }[event.statusId], '#e1b0f7'); return;
      case 'displacement_blocked': if (actor) { actor.play('block'); stage.float(actor.root.position, '阻挡', '#e3c99b'); await stage.timeline.animate(0.2); actor.play('idle'); } return;
      default: return;
    }
  }

  private positionMenu(menu: HTMLElement, anchor: Position): void {
    const p = this.stage.project(anchor, 0.8);
    const width = this.stage.container.clientWidth, height = this.stage.container.clientHeight;
    const menuWidth = menu.offsetWidth || 196, menuHeight = menu.offsetHeight;
    const x = p.x + 65 + menuWidth > width - 20 ? p.x - 65 - menuWidth : p.x + 65;
    menu.style.left = `${Math.max(12, Math.min(x, width - menuWidth - 12))}px`;
    menu.style.top = `${Math.max(8, Math.min(p.y - menuHeight / 2, height - menuHeight - 8))}px`;
  }
  private bindInput(): void {
    const canvas = this.stage.canvas, signal = this.abort.signal;
    canvas.addEventListener('pointerdown', (e) => {
      this.pointers.add(e.pointerId);
      if (e.button === 0) this.pointer = { x: e.clientX, y: e.clientY, id: e.pointerId, dragged: this.pointers.size > 1 };
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (this.pointer && Math.hypot(e.clientX - this.pointer.x, e.clientY - this.pointer.y) > 5) this.pointer.dragged = true;
      if (e.buttons || !this.session) return;
      const p = this.stage.pick(e.clientX, e.clientY), hash = p ? `${p.x},${p.y}` : '';
      if (hash !== this.lastHover) { this.lastHover = hash; this.session.hoverCell(p); }
    }, { signal });
    canvas.addEventListener('pointerup', (e) => {
      this.pointers.delete(e.pointerId);
      if (e.button !== 0 || !this.pointer || this.pointer.id !== e.pointerId) return;
      const tap = !this.pointer.dragged; this.pointer = undefined;
      if (tap && !document.body.classList.contains('screen-active')) { const p = this.stage.pick(e.clientX, e.clientY); if (p) this.session?.tapCell(p); }
    }, { signal });
    canvas.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.pointer = undefined; }, { signal });
    canvas.addEventListener('pointerleave', () => { this.lastHover = ''; this.session?.hoverCell(null); }, { signal });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); this.session?.cancel(); }, { signal });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).matches('input,select,textarea') || document.body.classList.contains('screen-active')) return;
      if (e.key === 'Escape') this.session?.cancel();
      if (e.key.toLowerCase() === 'r') this.stage.resetCamera();
      if (e.key === 'Enter' && this.currentVm?.confirm.canRelease) { e.preventDefault(); void this.session?.confirm(); }
    }, { signal });
  }
  dispose(): void { this.suspend(); this.abort.abort(); this.stage.onFrame = undefined; }
}
