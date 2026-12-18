/**
 * PixiJS 2D 表现层适配器：把交互层 BattleSession 接到 Pixi 场景 + DOM HUD + 事件动画。
 *
 * 「玩家怎么操作」的全部规则都在 src/interaction/BattleSession（四套表现层共用）；
 * 本文件只负责 Pixi 特有的事：像素拾取格、用 Pixi 渲染叠加层、EventAnimator 串行播放动画、
 * 复用共用 DomHud 画 HUD。带动画 → applyEvents 中 await 播放，播放期间由 Session 锁定输入。
 */
import { BattleState, LevelDef, Position, BattleEvent, ContentRegistry } from "@core/index";
import {
  BattleSession,
  BattleSessionHooks,
  SessionHost,
  ViewModel,
  ApplyOpts,
  UnitStatPatch,
} from "../../interaction";
import { DomHud } from "./DomHud";
import { Assets, Text } from "pixi.js";
import { Grid } from "./Grid";
import { GameStage } from "./GameStage";
import { BoardView } from "./BoardView";
import { OverlayView } from "./OverlayView";
import { UnitView } from "./UnitView";
import { Effects } from "./Effects";
import { EventAnimator } from "./EventAnimator";
import { Animator } from "./Anim";
import { battleBackgroundUrls } from "./AssetManifest";

export interface ControllerEls {
  menu: HTMLElement;
  info: HTMLElement;
  log: HTMLElement;
  hint: HTMLElement;
  turn: HTMLElement;
  confirmBar: HTMLElement;
  banner: HTMLElement;
}

export class BattleController implements SessionHost {
  readonly animates = true;

  private session: BattleSession;
  private hud: DomHud;
  private animator: Animator;

  private grid!: Grid;
  private board!: BoardView;
  private overlay!: OverlayView;
  private units!: UnitView;
  private effects!: Effects;
  private events!: EventAnimator;
  private previewLabels: Text[] = [];
  /** 战役模式：抑制战斗自带 banner，结算交给 CampaignDirector。 */
  private campaign = false;
  /** 关卡背景按需加载：切换关卡时递增，过期的异步加载结果直接丢弃。 */
  private backgroundToken = 0;
  private loadedBackgrounds = new Set<string>();

  constructor(private readonly registry: ContentRegistry, private stage: GameStage, els: ControllerEls) {
    this.animator = new Animator(this.stage.app.ticker);
    this.session = new BattleSession(registry, this);
    this.hud = new DomHud(
      els,
      {
        selectSkill: (id) => this.session.selectSkill(id),
        selectItem: (id) => this.session.selectItem(id),
        undoMove: () => this.session.undoMove(),
        endTurn: () => this.session.endActiveUnit(),
        rest: () => this.session.rest(),
        openLoadout: () => this.session.openLoadout(),
        confirm: () => void this.session.confirm(),
        cancel: () => this.session.cancel(),
        restart: () => this.session.restart(),
      },
      (menu, anchor) => this.positionMenu(menu, anchor)
    );
    this.bindInput();
    window.addEventListener("resize", () => {
      if (!this.grid) return;
      this.layoutBoard();
    });
  }

  get state(): BattleState {
    return this.session.getState();
  }

  // ---------- 公共 API ----------
  load(level: LevelDef): void {
    this.campaign = false;
    this.session = new BattleSession(this.registry, this);
    this.session.load(level);
  }

  /** 战役模式：用预装配状态开战，钩子（结束/养成/道具/休整）原样接入交互层。 */
  loadCampaignBattle(state: BattleState, level: LevelDef, hooks: Omit<BattleSessionHooks, "buildState">): void {
    this.campaign = true;
    this.session = new BattleSession(this.registry, this, { buildState: () => state, ...hooks });
    this.session.load(level);
  }

  /** 战斗中休整返回：应用按档案重算的我方属性补丁。 */
  updateUnitStats(patches: UnitStatPatch[]): void {
    this.session.applyStatPatches(patches);
  }
  tapCell(cell: Position): void {
    this.session.tapCell(cell);
  }
  selectSkill(skillId: string): void {
    this.session.selectSkill(skillId);
  }
  confirm(): void {
    void this.session.confirm();
  }
  undoMove(): void {
    this.session.undoMove();
  }
  endActiveUnit(): void {
    this.session.endActiveUnit();
  }

  // ---------- SessionHost 实现 ----------
  setupLevel(level: LevelDef, state: BattleState): void {
    this.grid = new Grid(state.board.width, state.board.height); // 尺寸取解析后的棋盘,layout 定义由核心层解析
    this.applyLevelBackground(level);
    this.layoutBoard();
    this.stage.units.sortableChildren = true; // 等距下按深度排序单位遮挡
    this.stage.clear();

    this.board = new BoardView();
    this.board.build(state, this.grid, this.stage.board);
    this.overlay = new OverlayView();
    this.overlay.build(this.grid, this.stage.overlay);
    this.units = new UnitView();
    // 立绘可读性补偿:棋盘越大 world 缩得越小,立绘按比例放大(上限防止挤占相邻格)。
    const comp = Math.min(1.4, Math.max(1, 0.72 / this.stage.world.scale.x));
    this.units.build(this.grid, this.stage.units, comp);
    this.effects = new Effects(this.stage.fx, this.stage.world, this.grid, this.animator);
    this.events = new EventAnimator(this.grid, this.units, this.board, this.effects, this.animator);
    this.units.sync(state);
  }

  /**
   * 关卡背景懒加载：已加载的直接切换；未加载的先沿用默认背景并按需拉取，
   * 加载完成后若仍停留在同一关再切换，避免首屏一次性下载全部关卡背景。
   */
  private applyLevelBackground(level: LevelDef): void {
    const id = level.backgroundId as keyof typeof battleBackgroundUrls | undefined;
    const url = (id && battleBackgroundUrls[id]) || battleBackgroundUrls.default;
    const token = ++this.backgroundToken;
    if (this.loadedBackgrounds.has(url) || url === battleBackgroundUrls.default) {
      this.stage.setBackground(url);
      return;
    }
    this.stage.setBackground(battleBackgroundUrls.default);
    void Assets.load(url)
      .then(() => {
        this.loadedBackgrounds.add(url);
        if (token === this.backgroundToken) this.stage.setBackground(url);
      })
      .catch(() => {
        /* 加载失败保留默认背景，不阻断战斗 */
      });
  }

  private layoutBoard(): void {
    const placement = this.stage.resizeForBoard(this.grid.pxWidth, this.grid.pxHeight);
    this.stage.world.scale.set(placement.scale);
    this.stage.world.position.set(placement.x, placement.y);
  }

  render(vm: ViewModel): void {
    if (!this.overlay) return;
    this.clearPreviewLabels();
    this.overlay.show(vm.overlay);
    this.units.setSelected(vm.overlay.selectedUnitId);
    if (!vm.busy) this.units.sync(vm.state);
    this.drawPreviewLabels(vm.overlay.damage ?? []);
    this.hud.render(this.campaign && vm.banner ? { ...vm, banner: null } : vm);
  }

  async applyEvents(events: BattleEvent[], opts: ApplyOpts, state: BattleState): Promise<void> {
    if (opts.resetActor) {
      const s = this.units.get(opts.resetActor.id);
      if (s) {
        const c = this.grid.center(opts.resetActor.fromPos);
        s.container.position.set(c.x, c.y); // 从本回合起点走起
      }
    }
    await this.events.play(events);
    this.units.sync(state);
  }

  delay(sec: number): Promise<void> {
    return this.animator.wait(sec);
  }

  log(msg: string): void {
    this.hud.log(msg);
  }
  clearLog(): void {
    this.hud.clearLog();
  }

  // ---------- 输入 ----------
  private bindInput(): void {
    const canvas = this.stage.canvas;
    canvas.addEventListener("mousemove", (e) => {
      this.session.hoverCell(this.pick(e.clientX, e.clientY));
    });
    canvas.addEventListener("click", (e) => {
      const cell = this.pick(e.clientX, e.clientY);
      if (cell) this.session.tapCell(cell);
    });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.session.cancel();
    });
    canvas.addEventListener(
      "touchend",
      (e) => {
        const t = e.changedTouches[0];
        if (!t) return;
        const cell = this.pick(t.clientX, t.clientY);
        if (cell) this.session.tapCell(cell);
      },
      { passive: true }
    );
  }

  /**
   * 显示像素 → 逻辑像素的换算比例。X/Y 分开计算：canvas 被 CSS 缩放时
   * 宽高比不一定与逻辑宽高比一致（autoDensity 写死了内联 height，max-width 只压宽），
   * 用统一比例会让 Y 逐行累积偏移——越靠下的格子越明显错位。
   */
  private viewScale(rect: DOMRect): { sx: number; sy: number } {
    return {
      sx: rect.width > 0 ? this.stage.app.screen.width / rect.width : 1,
      sy: rect.height > 0 ? this.stage.app.screen.height / rect.height : 1,
    };
  }

  private pick(clientX: number, clientY: number): Position | null {
    const rect = this.stage.canvas.getBoundingClientRect();
    const p = this.clientToWorldPixel(clientX, clientY, rect);
    return this.grid.pixelToCell(p.x, p.y);
  }

  /** 把浮动菜单定位到行动单位旁（贴右，越界翻左/夹紧）。 */
  private positionMenu(menu: HTMLElement, anchor: Position): void {
    const rect = this.stage.canvas.getBoundingClientRect();
    const { sx, sy } = this.viewScale(rect);
    const c = this.grid.center(anchor);
    const ax = (this.stage.world.position.x + c.x * this.stage.world.scale.x) / sx;
    const ay = (this.stage.world.position.y + c.y * this.stage.world.scale.y) / sy;
    const menuW = menu.offsetWidth || 150;
    const menuH = menu.offsetHeight || 0;
    let left = ax + 30;
    if (left + menuW > rect.width) left = ax - 30 - menuW;
    left = Math.max(0, Math.min(left, rect.width - menuW));
    let top = ay - menuH / 2;
    top = Math.max(0, Math.min(top, rect.height - menuH));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  private clientToWorldPixel(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } {
    const { sx, sy } = this.viewScale(rect);
    const stageX = (clientX - rect.left) * sx;
    const stageY = (clientY - rect.top) * sy;
    return {
      x: (stageX - this.stage.world.position.x) / this.stage.world.scale.x,
      y: (stageY - this.stage.world.position.y) / this.stage.world.scale.y,
    };
  }

  // ---------- 预览伤害飘标（静态 Pixi 文本，随刷新清空）----------
  private clearPreviewLabels(): void {
    for (const t of this.previewLabels) t.destroy();
    this.previewLabels = [];
  }
  private drawPreviewLabels(labels: NonNullable<ViewModel["overlay"]["damage"]>): void {
    // 大棋盘缩小后世界坐标系文字会一起缩小,按 world 缩放补偿字号保证屏显可读。
    const comp = Math.min(2.2, Math.max(1, 1 / this.stage.world.scale.x));
    for (const l of labels) {
      const c = this.grid.center(l.pos);
      const color = l.kind === "heal" ? "#5fcf6a" : l.lethal ? "#ff5a45" : "#ffd24a";
      const t = new Text({
        text: `${l.kind === "heal" ? "+" : "-"}${l.amount}`,
        style: { fontSize: Math.round(20 * comp), fill: color, fontWeight: "bold", stroke: { color: 0x000000, width: 4 } },
      });
      t.anchor.set(0.5);
      t.position.set(c.x, c.y - 26);
      this.stage.fx.addChild(t);
      this.previewLabels.push(t);
    }
  }
}
