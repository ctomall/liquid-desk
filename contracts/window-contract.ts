// LiquidDesk 窗口契约（v0.2.0）
// 定义桌面窗口的角色、尺寸、拖拽、焦点、缩放、菜单、快捷键与玻璃降级。
// 生命周期状态机与 reducer 见 docs/brief/engineering-brief.md §4.4 / contracts/window-fsm.ts。
// 所有视觉值通过 token 引用 contracts/tokens.json；本文件不写死颜色/尺寸。
// 校验：node scripts/validate-contracts.mjs

import type { TokenName } from './generated/token-names';

export const WINDOW_CONTRACT_VERSION = 2;

export type GlassTier = 'L0' | 'L1' | 'L2';
export type WindowRole = 'main' | 'panel' | 'dialog' | 'utility';
export type ChromeStyle = 'hiddenInset' | 'hidden' | 'default';
export type RestorePolicy = 'exact' | 'clamp' | 'default';

export interface WindowRoleContract {
  readonly role: WindowRole;
  readonly singleton: boolean;
  readonly resizable: boolean;
  readonly modal: boolean;
  readonly attachable: boolean;
  readonly chrome: ChromeStyle;
  readonly defaultGlassTier: GlassTier;
  readonly restore: RestorePolicy;
  readonly focusOnOpen: boolean;
  readonly minWidth: TokenName;
  readonly minHeight: TokenName;
  readonly defaultWidth: TokenName;
  readonly defaultHeight: TokenName;
}

export type WindowStatus =
  | 'declared'
  | 'materializing'
  | 'loading'
  | 'ready'
  | 'hidden'
  | 'closing'
  | 'closed'
  | 'failed';

export type WindowEventType =
  | 'CREATE'
  | 'MATERIALIZED'
  | 'MATERIALIZE_FAILED'
  | 'RENDERER_READY'
  | 'LOAD_FAILED'
  | 'HIDE'
  | 'SHOW'
  | 'CLOSE_REQUEST'
  | 'CLOSED'
  | 'CLOSE_TIMEOUT'
  | 'CRASH'
  | 'RETRY'
  | 'DISMISS'
  | 'FOCUS_CHANGED';

export type DegradationTrigger =
  | 'os-too-old'
  | 'reduce-transparency'
  | 'increase-contrast'
  | 'low-power'
  | 'software-rendering'
  | 'gpu-blacklist'
  | 'native-bridge-missing'
  | 'native-bridge-crashed'
  | 'native-bridge-timeout'
  | 'policy-disallows-native'
  | 'user-preference';

export interface DegradationTierContract {
  readonly tier: GlassTier;
  readonly material: 'native-liquid-glass' | 'vibrancy-css' | 'opaque';
  readonly opacity: 'translucent' | 'opaque';
  readonly surfaceToken: TokenName;
  readonly blurToken: TokenName | null;
  readonly requiresNativeBridge: boolean;
  readonly fallbackTriggers: readonly DegradationTrigger[];
  readonly evidence: readonly string[];
}

export interface GlassCapability {
  readonly tier: GlassTier;
  readonly reason: 'supported' | DegradationTrigger;
  readonly triggers: readonly DegradationTrigger[];
}

export interface ShortcutContract {
  readonly id: string;
  readonly accelerator: string;
  readonly scope: 'app' | 'window' | 'panel' | 'list' | 'overlay';
  readonly when: string;
}

export interface WindowContract {
  readonly contractVersion: number;
  readonly tokensVersion: string;
  readonly maxGlassDepth: 3;
  readonly roles: Readonly<Record<WindowRole, WindowRoleContract>>;
  readonly titlebar: {
    readonly height: TokenName;
    readonly trafficLights: {
      readonly position: 'leading';
      readonly insetX: TokenName;
      readonly insetY: TokenName;
      readonly diameter: TokenName;
      readonly gap: TokenName;
      readonly order: readonly ['close', 'miniaturize', 'zoom'];
    };
    readonly dragRegion: {
      readonly height: TokenName;
      readonly interactiveSelectors: readonly string[];
      readonly doubleClick: 'zoom' | 'minimize';
    };
    readonly inactiveOpacity: TokenName;
  };
  readonly glass: {
    readonly maxLayers: TokenName;
    readonly rootSurfacePerWindow: 1;
    readonly allowNestedBackdropFilter: false;
    readonly blur: {
      readonly chrome: TokenName;
      readonly panel: TokenName;
      readonly overlay: TokenName;
      readonly popover: TokenName;
    };
    readonly tint: TokenName;
    readonly stroke: TokenName;
    readonly specular: TokenName;
  };
  readonly focus: {
    readonly initial: 'firstTabbable' | 'window';
    readonly restoreOnClose: true;
    readonly trap: readonly ['dialog', 'commandPalette'];
    readonly ring: {
      readonly color: TokenName;
      readonly width: TokenName;
      readonly offset: TokenName;
    };
  };
  readonly zoom: {
    readonly min: 0.8;
    readonly max: 1.5;
    readonly step: 0.1;
    readonly reset: 1;
    readonly persistence: 'per-window';
    readonly applyTo: 'webContents';
  };
  readonly lifecycle: {
    readonly statuses: readonly [
      'declared',
      'materializing',
      'loading',
      'ready',
      'hidden',
      'closing',
      'closed',
      'failed',
    ];
    readonly terminal: 'closed';
    readonly visibleOnlyIn: readonly ['ready'];
    readonly requireRendererReady: true;
    readonly focusIsMetadata: true;
  };
  readonly menu: {
    readonly app: readonly string[];
    readonly file: readonly string[];
    readonly edit: readonly string[];
    readonly view: readonly string[];
    readonly window: readonly string[];
    readonly help: readonly string[];
    readonly contextual: boolean;
  };
  readonly shortcuts: readonly ShortcutContract[];
  readonly degradation: readonly DegradationTierContract[];
}

export const windowContract = {
  contractVersion: WINDOW_CONTRACT_VERSION,
  tokensVersion: '0.2.0',
  maxGlassDepth: 3,
  roles: {
    main: {
      role: 'main',
      singleton: true,
      resizable: true,
      modal: false,
      attachable: false,
      chrome: 'hiddenInset',
      defaultGlassTier: 'L1',
      restore: 'clamp',
      focusOnOpen: true,
      minWidth: 'ld.size.window.minWidth',
      minHeight: 'ld.size.window.minHeight',
      defaultWidth: 'ld.size.window.defaultWidth',
      defaultHeight: 'ld.size.window.defaultHeight',
    },
    panel: {
      role: 'panel',
      singleton: false,
      resizable: true,
      modal: false,
      attachable: true,
      chrome: 'hidden',
      defaultGlassTier: 'L1',
      restore: 'clamp',
      focusOnOpen: false,
      minWidth: 'ld.size.panel.minWidth',
      minHeight: 'ld.size.panel.minHeight',
      defaultWidth: 'ld.size.panel.defaultWidth',
      defaultHeight: 'ld.size.panel.defaultHeight',
    },
    dialog: {
      role: 'dialog',
      singleton: false,
      resizable: false,
      modal: true,
      attachable: false,
      chrome: 'hidden',
      defaultGlassTier: 'L1',
      restore: 'default',
      focusOnOpen: true,
      minWidth: 'ld.size.dialog.minWidth',
      minHeight: 'ld.size.dialog.minHeight',
      defaultWidth: 'ld.size.dialog.width',
      defaultHeight: 'ld.size.dialog.defaultHeight',
    },
    utility: {
      role: 'utility',
      singleton: true,
      resizable: true,
      modal: false,
      attachable: false,
      chrome: 'hidden',
      defaultGlassTier: 'L1',
      restore: 'clamp',
      focusOnOpen: false,
      minWidth: 'ld.size.utility.minWidth',
      minHeight: 'ld.size.utility.minHeight',
      defaultWidth: 'ld.size.utility.defaultWidth',
      defaultHeight: 'ld.size.utility.defaultHeight',
    },
  },
  titlebar: {
    height: 'ld.size.titlebarHeight',
    trafficLights: {
      position: 'leading',
      insetX: 'ld.size.trafficLight.insetX',
      insetY: 'ld.size.trafficLight.insetY',
      diameter: 'ld.size.trafficLight.diameter',
      gap: 'ld.size.trafficLight.gap',
      order: ['close', 'miniaturize', 'zoom'],
    },
    dragRegion: {
      height: 'ld.size.titlebarHeight',
      interactiveSelectors: [
        'button',
        'input',
        'textarea',
        'select',
        'a',
        '[contenteditable="true"]',
        '[role="button"]',
        '[data-no-drag="true"]',
      ],
      doubleClick: 'zoom',
    },
    inactiveOpacity: 'ld.material.inactiveWindowOpacity',
  },
  glass: {
    maxLayers: 'ld.material.glassMaxLayers',
    rootSurfacePerWindow: 1,
    allowNestedBackdropFilter: false,
    scrim: 'ld.color.glass.scrim',
    surface: 'ld.color.glass.fill',
    blur: {
      chrome: 'ld.material.blur.chrome',
      panel: 'ld.material.blur.panel',
      overlay: 'ld.material.blur.overlay',
      popover: 'ld.material.blur.popover',
    },
    tint: 'ld.color.glass.tintAmbient',
    stroke: 'ld.color.glass.stroke',
    specular: 'ld.color.glass.specular',
  },
  focus: {
    initial: 'firstTabbable',
    restoreOnClose: true,
    trap: ['dialog', 'commandPalette'],
    ring: {
      color: 'ld.color.accent.focusRing',
      width: 'ld.size.focusRingWidth',
      offset: 'ld.size.focusRingOffset',
    },
  },
  zoom: {
    min: 0.8,
    max: 1.5,
    step: 0.1,
    reset: 1,
    persistence: 'per-window',
    applyTo: 'webContents',
  },
  lifecycle: {
    statuses: ['declared', 'materializing', 'loading', 'ready', 'hidden', 'closing', 'closed', 'failed'],
    terminal: 'closed',
    visibleOnlyIn: ['ready'],
    requireRendererReady: true,
    focusIsMetadata: true,
  },
  menu: {
    app: ['about', 'settings', 'services', 'hide', 'hideOthers', 'showAll', 'quit'],
    file: ['newWindow', 'closeWindow', 'exportDiagnostics'],
    edit: ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'],
    view: ['toggleSidebar', 'commandPalette', 'zoomIn', 'zoomOut', 'resetZoom', 'toggleFullScreen'],
    window: ['minimize', 'zoom', 'cycleWindows', 'bringAllToFront'],
    help: ['documentation', 'keyboardShortcuts', 'reportIssue'],
    contextual: true,
  },
  shortcuts: [
    { id: 'app.quit', accelerator: 'Cmd+Q', scope: 'app', when: 'always' },
    { id: 'app.hide', accelerator: 'Cmd+H', scope: 'app', when: 'always' },
    { id: 'app.settings', accelerator: 'Cmd+,', scope: 'app', when: 'always' },
    { id: 'window.new', accelerator: 'Cmd+N', scope: 'window', when: 'appFocused' },
    { id: 'window.close', accelerator: 'Cmd+W', scope: 'window', when: 'windowFocused' },
    { id: 'window.minimize', accelerator: 'Cmd+M', scope: 'window', when: 'windowFocused' },
    { id: 'window.fullscreen', accelerator: 'Ctrl+Cmd+F', scope: 'window', when: 'windowFocused' },
    { id: 'window.cycle', accelerator: 'Cmd+`', scope: 'window', when: 'appFocused' },
    { id: 'window.zoomReset', accelerator: 'Cmd+0', scope: 'window', when: 'windowFocused' },
    { id: 'zoom.in', accelerator: 'Cmd+=', scope: 'window', when: 'windowFocused' },
    { id: 'zoom.out', accelerator: 'Cmd+-', scope: 'window', when: 'windowFocused' },
    { id: 'commandPalette.open', accelerator: 'Cmd+K', scope: 'window', when: 'windowFocused' },
    { id: 'panel.toggle', accelerator: 'Cmd+Alt+S', scope: 'window', when: 'windowFocused' },
    { id: 'overlay.dismiss', accelerator: 'Escape', scope: 'overlay', when: 'overlayOpen' },
    { id: 'overlay.next', accelerator: 'ArrowDown', scope: 'overlay', when: 'listOpen' },
    { id: 'overlay.prev', accelerator: 'ArrowUp', scope: 'overlay', when: 'listOpen' },
    { id: 'overlay.confirm', accelerator: 'Enter', scope: 'overlay', when: 'listOpen' },
    { id: 'list.next', accelerator: 'ArrowDown', scope: 'list', when: 'listFocused' },
    { id: 'list.prev', accelerator: 'ArrowUp', scope: 'list', when: 'listFocused' },
  ],
  degradation: [
    {
      tier: 'L2',
      material: 'native-liquid-glass',
      opacity: 'translucent',
      surfaceToken: 'ld.color.glass.fill',
      blurToken: 'ld.material.blur.overlay',
      requiresNativeBridge: true,
      fallbackTriggers: [],
      evidence: [
        '3 场景与系统原生控件并排截图（light/dark/active）',
        'native bridge 崩溃注入测试',
        '审核与分发渠道结论',
        '包体与冷启动增量报告',
      ],
    },
    {
      tier: 'L1',
      material: 'vibrancy-css',
      opacity: 'translucent',
      surfaceToken: 'ld.color.glass.fill',
      blurToken: 'ld.material.blur.panel',
      requiresNativeBridge: false,
      fallbackTriggers: [
        'native-bridge-missing',
        'native-bridge-crashed',
        'native-bridge-timeout',
        'policy-disallows-native',
      ],
      evidence: [
        'vibrancy 材质与 CSS 高光在 4 态下的一致性截图',
        '三窗口拖拽/缩放 p95 帧时间',
        '亮/暗主题 token 命中检查',
      ],
    },
    {
      tier: 'L0',
      material: 'opaque',
      opacity: 'opaque',
      surfaceToken: 'ld.color.surface.opaque',
      blurToken: null,
      requiresNativeBridge: false,
      fallbackTriggers: [
        'os-too-old',
        'reduce-transparency',
        'increase-contrast',
        'low-power',
        'software-rendering',
        'gpu-blacklist',
        'user-preference',
      ],
      evidence: [
        '对比度门禁全量 PASS',
        'L0 与 L1 布局/交互一致性视觉回归',
        'Reduce Transparency / Increase Contrast 真机截图',
      ],
    },
  ],
} as const satisfies WindowContract;

export type WindowRoleId = keyof typeof windowContract.roles;
