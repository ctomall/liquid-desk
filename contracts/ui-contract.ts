// LiquidDesk UI 契约（v0.2.0）
// 这是“stitch 出图”和“代码实现”共同引用的唯一组件契约。
// - 视觉值只允许通过 tokenSlots 引用 contracts/tokens.json 中的 token；
// - props / variants / states / a11y 是 stitch 标注与代码实现的共同验收面；
// - 本文件不 import 任何运行时实现，只做类型与数据契约。
// 校验：node scripts/validate-contracts.mjs

import type { TokenName } from './generated/token-names';

export const UI_CONTRACT_VERSION = 2;

export type ComponentLayer = 'chrome' | 'content' | 'overlay';

export type InteractionState =
  | 'default'
  | 'hover'
  | 'active'
  | 'focus-visible'
  | 'selected'
  | 'disabled'
  | 'loading'
  | 'error'
  | 'empty'
  | 'inactive';

export type A11yRole =
  | 'region'
  | 'toolbar'
  | 'complementary'
  | 'navigation'
  | 'dialog'
  | 'alertdialog'
  | 'group'
  | 'button'
  | 'textbox'
  | 'status'
  | 'table'
  | 'list'
  | 'listitem'
  | 'main';

export interface A11yContract {
  readonly role: A11yRole;
  readonly keyboard: readonly string[];
  readonly focusTrap: boolean;
  readonly announce: 'off' | 'polite' | 'assertive';
  readonly reducedMotion: 'required';
  readonly targetSizeToken: TokenName;
}

export type PropType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'slot'
  | 'callback'
  | 'token';

export interface PropSpec {
  readonly name: string;
  readonly type: PropType;
  readonly required: boolean;
  readonly values?: readonly string[];
  readonly note?: string;
}

export interface ComponentContract {
  readonly id: string;
  readonly layer: ComponentLayer;
  readonly glassDepth: 0 | 1 | 2 | 3;
  readonly interactive: boolean;
  readonly variants: readonly string[];
  readonly states: readonly InteractionState[];
  readonly tokenSlots: Readonly<Record<string, TokenName>>;
  readonly props: readonly PropSpec[];
  readonly a11y: A11yContract;
  readonly notes?: string;
}

export interface UiContract {
  readonly contractVersion: number;
  readonly tokensVersion: string;
  readonly maxGlassDepth: 3;
  readonly components: Readonly<Record<string, ComponentContract>>;
}

const target = 'ld.size.minTargetSize' as const;

export const uiContract = {
  contractVersion: UI_CONTRACT_VERSION,
  tokensVersion: '0.2.0',
  maxGlassDepth: 3,
  components: {
    windowFrame: {
      id: 'windowFrame',
      layer: 'chrome',
      glassDepth: 1,
      interactive: false,
      variants: ['main', 'panel', 'dialog', 'utility'],
      states: ['default', 'focus-visible', 'inactive', 'disabled'],
      tokenSlots: {
        surface: 'ld.color.glass.fill',
        stroke: 'ld.color.glass.stroke',
        specular: 'ld.color.glass.specular',
        radius: 'ld.radius.window',
        shadow: 'ld.shadow.window',
        titlebarHeight: 'ld.size.titlebarHeight',
        blur: 'ld.material.blur.chrome',
        trafficInsetX: 'ld.size.trafficLight.insetX',
        trafficInsetY: 'ld.size.trafficLight.insetY',
        trafficDiameter: 'ld.size.trafficLight.diameter',
        trafficGap: 'ld.size.trafficLight.gap',
        text: 'ld.color.text.primary',
        focusRing: 'ld.color.accent.focusRing',
      },
      props: [
        { name: 'title', type: 'string', required: true },
        { name: 'role', type: 'enum', required: true, values: ['main', 'panel', 'dialog', 'utility'] },
        { name: 'active', type: 'boolean', required: false },
        { name: 'children', type: 'slot', required: true },
      ],
      a11y: {
        role: 'region',
        keyboard: ['Cmd+W', 'Cmd+M', 'Cmd+Q'],
        focusTrap: false,
        announce: 'off',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
      notes: '唯一玻璃根表面；标题栏 drag region 见 window-contract.ts。',
    },

    glassPanel: {
      id: 'glassPanel',
      layer: 'content',
      glassDepth: 2,
      interactive: false,
      variants: ['fill', 'raised', 'overlay'],
      states: ['default'],
      tokenSlots: {
        surfaceFill: 'ld.color.glass.fill',
        surfaceRaised: 'ld.color.glass.raised',
        surfaceOverlay: 'ld.color.glass.overlay',
        stroke: 'ld.color.glass.stroke',
        radius: 'ld.radius.panel',
        shadow: 'ld.shadow.panel',
        padding: 'ld.space.s6',
        blur: 'ld.material.blur.panel',
        text: 'ld.color.text.primary',
      },
      props: [
        { name: 'tone', type: 'enum', required: false, values: ['fill', 'raised', 'overlay'] },
        { name: 'padding', type: 'enum', required: false, values: ['none', 'compact', 'regular', 'spacious'] },
        { name: 'children', type: 'slot', required: true },
      ],
      a11y: {
        role: 'region',
        keyboard: [],
        focusTrap: false,
        announce: 'off',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
      notes: 'glassDepth 2；禁止在滚动内容内再叠 backdrop-filter。',
    },

    toolbar: {
      id: 'toolbar',
      layer: 'content',
      glassDepth: 0,
      interactive: true,
      variants: ['window', 'panel', 'inline'],
      states: ['default', 'hover', 'active', 'focus-visible', 'disabled'],
      tokenSlots: {
        height: 'ld.size.toolbarHeight',
        surface: 'ld.color.glass.raised',
        stroke: 'ld.color.glass.stroke',
        text: 'ld.color.text.primary',
        paddingX: 'ld.space.s5',
        gap: 'ld.space.s4',
        radius: 'ld.radius.control',
        iconSize: 'ld.size.iconSize',
        motion: 'ld.motion.duration.fast',
      },
      props: [
        { name: 'variant', type: 'enum', required: false, values: ['window', 'panel', 'inline'] },
        { name: 'leading', type: 'slot', required: false },
        { name: 'trailing', type: 'slot', required: false },
        { name: 'label', type: 'string', required: false },
      ],
      a11y: {
        role: 'toolbar',
        keyboard: ['ArrowLeft', 'ArrowRight', 'Tab'],
        focusTrap: false,
        announce: 'off',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    sidebar: {
      id: 'sidebar',
      layer: 'content',
      glassDepth: 1,
      interactive: true,
      variants: ['expanded', 'rail'],
      states: ['default', 'hover', 'active', 'focus-visible', 'selected', 'disabled'],
      tokenSlots: {
        width: 'ld.size.sidebar.width',
        railWidth: 'ld.size.sidebar.railWidth',
        itemHeight: 'ld.size.sidebarItemHeight',
        surface: 'ld.color.glass.fill',
        stroke: 'ld.color.glass.stroke',
        radius: 'ld.radius.control',
        textPrimary: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        selection: 'ld.color.selection.fill',
        padding: 'ld.space.s4',
        blur: 'ld.material.blur.panel',
        motion: 'ld.motion.duration.base',
      },
      props: [
        { name: 'collapsed', type: 'boolean', required: false },
        { name: 'activeId', type: 'string', required: false },
        { name: 'items', type: 'slot', required: true },
        { name: 'onSelect', type: 'callback', required: true },
      ],
      a11y: {
        role: 'navigation',
        keyboard: ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter'],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    commandPalette: {
      id: 'commandPalette',
      layer: 'overlay',
      glassDepth: 2,
      interactive: true,
      variants: ['default'],
      states: ['default', 'hover', 'active', 'focus-visible', 'selected', 'disabled', 'loading', 'empty', 'error'],
      tokenSlots: {
        width: 'ld.size.commandPalette.width',
        maxHeight: 'ld.size.commandPalette.maxHeight',
        surface: 'ld.color.glass.overlay',
        radius: 'ld.radius.modal',
        shadow: 'ld.shadow.popover',
        blur: 'ld.material.blur.overlay',
        inputHeight: 'ld.size.controlHeightLarge',
        rowHeight: 'ld.size.rowHeight',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        focusRing: 'ld.color.accent.focusRing',
        padding: 'ld.space.s4',
        motion: 'ld.motion.duration.fast',
      },
      props: [
        { name: 'open', type: 'boolean', required: true },
        { name: 'query', type: 'string', required: false },
        { name: 'commands', type: 'slot', required: true },
        { name: 'onQueryChange', type: 'callback', required: true },
        { name: 'onSelect', type: 'callback', required: true },
      ],
      a11y: {
        role: 'dialog',
        keyboard: ['Escape', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab'],
        focusTrap: true,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
      notes: '焦点陷阱 + 关闭后焦点回到触发元素。',
    },

    dataCard: {
      id: 'dataCard',
      layer: 'content',
      glassDepth: 0,
      interactive: false,
      variants: ['metric', 'list', 'chart'],
      states: ['default', 'loading', 'error', 'empty'],
      tokenSlots: {
        surface: 'ld.color.glass.fill',
        radius: 'ld.radius.card',
        shadow: 'ld.shadow.panel',
        padding: 'ld.space.s6',
        gap: 'ld.space.s4',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        titleSize: 'ld.typography.size.headline',
        metricSize: 'ld.typography.size.title1',
        motion: 'ld.motion.duration.base',
      },
      props: [
        { name: 'variant', type: 'enum', required: false, values: ['metric', 'list', 'chart'] },
        { name: 'title', type: 'string', required: true },
        { name: 'value', type: 'string', required: false },
        { name: 'trend', type: 'enum', required: false, values: ['up', 'down', 'flat'] },
        { name: 'children', type: 'slot', required: false },
      ],
      a11y: {
        role: 'region',
        keyboard: [],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    button: {
      id: 'button',
      layer: 'content',
      glassDepth: 0,
      interactive: true,
      variants: ['primary', 'secondary', 'ghost', 'destructive'],
      states: ['default', 'hover', 'active', 'focus-visible', 'disabled', 'loading'],
      tokenSlots: {
        surfacePrimary: 'ld.color.accent.fill',
        surfaceHover: 'ld.color.accent.fillHover',
        surfacePressed: 'ld.color.accent.fillPressed',
        textOnAccent: 'ld.color.accent.on',
        text: 'ld.color.text.primary',
        textDisabled: 'ld.color.text.disabled',
        destructiveSurface: 'ld.color.status.danger',
        destructiveOn: 'ld.color.accent.on',
        radius: 'ld.radius.control',
        height: 'ld.size.controlHeight',
        heightLarge: 'ld.size.controlHeightLarge',
        paddingX: 'ld.space.s5',
        fontSize: 'ld.typography.size.body',
        weight: 'ld.typography.weight.medium',
        focusRing: 'ld.color.accent.focusRing',
        ringWidth: 'ld.size.focusRingWidth',
        ringOffset: 'ld.size.focusRingOffset',
        motion: 'ld.motion.duration.fast',
        stroke: 'ld.color.glass.stroke',
      },
      props: [
        { name: 'variant', type: 'enum', required: false, values: ['primary', 'secondary', 'ghost', 'destructive'] },
        { name: 'size', type: 'enum', required: false, values: ['regular', 'large'] },
        { name: 'disabled', type: 'boolean', required: false },
        { name: 'loading', type: 'boolean', required: false },
        { name: 'label', type: 'string', required: true },
        { name: 'icon', type: 'slot', required: false },
        { name: 'onPress', type: 'callback', required: true },
      ],
      a11y: {
        role: 'button',
        keyboard: ['Enter', 'Space'],
        focusTrap: false,
        announce: 'off',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    statusPill: {
      id: 'statusPill',
      layer: 'content',
      glassDepth: 0,
      interactive: false,
      variants: ['success', 'warning', 'danger', 'info', 'neutral'],
      states: ['default'],
      tokenSlots: {
        success: 'ld.color.status.success',
        warning: 'ld.color.status.warning',
        danger: 'ld.color.status.danger',
        info: 'ld.color.status.info',
        neutral: 'ld.color.text.secondary',
        surface: 'ld.color.glass.raised',
        radius: 'ld.radius.full',
        height: 'ld.size.controlHeightSmall',
        fontSize: 'ld.typography.size.caption1',
        paddingX: 'ld.space.s4',
        paddingY: 'ld.space.s1',
        stroke: 'ld.color.glass.stroke',
      },
      props: [
        { name: 'tone', type: 'enum', required: true, values: ['success', 'warning', 'danger', 'info', 'neutral'] },
        { name: 'label', type: 'string', required: true },
      ],
      a11y: {
        role: 'status',
        keyboard: [],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    textField: {
      id: 'textField',
      layer: 'content',
      glassDepth: 0,
      interactive: true,
      variants: ['default', 'search'],
      states: ['default', 'hover', 'active', 'focus-visible', 'disabled', 'error'],
      tokenSlots: {
        surface: 'ld.color.glass.raised',
        stroke: 'ld.color.glass.stroke',
        radius: 'ld.radius.field',
        height: 'ld.size.controlHeight',
        paddingX: 'ld.space.s5',
        text: 'ld.color.text.primary',
        placeholder: 'ld.color.text.secondary',
        focusRing: 'ld.color.accent.focusRing',
        ringWidth: 'ld.size.focusRingWidth',
        ringOffset: 'ld.size.focusRingOffset',
        error: 'ld.color.status.danger',
        disabled: 'ld.color.text.disabled',
        motion: 'ld.motion.duration.fast',
      },
      props: [
        { name: 'value', type: 'string', required: true },
        { name: 'placeholder', type: 'string', required: false },
        { name: 'kind', type: 'enum', required: false, values: ['default', 'search'] },
        { name: 'invalid', type: 'boolean', required: false },
        { name: 'disabled', type: 'boolean', required: false },
        { name: 'onChange', type: 'callback', required: true },
      ],
      a11y: {
        role: 'textbox',
        keyboard: ['Tab', 'Escape'],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    dialog: {
      id: 'dialog',
      layer: 'overlay',
      glassDepth: 2,
      interactive: false,
      variants: ['standard', 'destructive'],
      states: ['default', 'focus-visible', 'loading', 'error'],
      tokenSlots: {
        surface: 'ld.color.glass.overlay',
        radius: 'ld.radius.modal',
        shadow: 'ld.shadow.popover',
        blur: 'ld.material.blur.overlay',
        width: 'ld.size.dialog.width',
        padding: 'ld.space.s8',
        gap: 'ld.space.s6',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        destructive: 'ld.color.status.danger',
        motion: 'ld.motion.duration.base',
      },
      props: [
        { name: 'open', type: 'boolean', required: true },
        { name: 'title', type: 'string', required: true },
        { name: 'description', type: 'string', required: false },
        { name: 'destructive', type: 'boolean', required: false },
        { name: 'children', type: 'slot', required: false },
        { name: 'onClose', type: 'callback', required: true },
      ],
      a11y: {
        role: 'alertdialog',
        keyboard: ['Escape', 'Tab'],
        focusTrap: true,
        announce: 'assertive',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    chart: {
      id: 'chart',
      layer: 'content',
      glassDepth: 0,
      interactive: false,
      variants: ['line', 'bar', 'sparkline'],
      states: ['default', 'loading', 'empty', 'error'],
      tokenSlots: {
        surface: 'ld.color.glass.fill',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        series1: 'ld.color.text.link',
        series2: 'ld.color.status.success',
        series3: 'ld.color.status.warning',
        series4: 'ld.color.status.danger',
        grid: 'ld.color.glass.stroke',
        radius: 'ld.radius.card',
        padding: 'ld.space.s6',
        fontSize: 'ld.typography.size.caption1',
        lineHeight: 'ld.typography.lineHeight.caption1',
      },
      props: [
        { name: 'variant', type: 'enum', required: false, values: ['line', 'bar', 'sparkline'] },
        { name: 'series', type: 'slot', required: true },
        { name: 'loading', type: 'boolean', required: false },
        { name: 'empty', type: 'boolean', required: false },
        { name: 'error', type: 'string', required: false },
        { name: 'onPointSelect', type: 'callback', required: false },
      ],
      a11y: {
        role: 'region',
        keyboard: [],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
      notes: '系列色复用可访问的语义 token（link/status），禁止再引入未入对比度门禁的图表色；图例/标签必须同时表达系列，不能只靠颜色。',
    },

    table: {
      id: 'table',
      layer: 'content',
      glassDepth: 0,
      interactive: true,
      variants: ['compact', 'comfortable'],
      states: ['default', 'hover', 'active', 'focus-visible', 'selected', 'disabled', 'loading', 'empty', 'error'],
      tokenSlots: {
        surface: 'ld.color.glass.fill',
        headerSurface: 'ld.color.glass.raised',
        stroke: 'ld.color.glass.stroke',
        rowHeight: 'ld.size.rowHeight',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        selection: 'ld.color.selection.fill',
        radius: 'ld.radius.card',
        paddingX: 'ld.space.s4',
        fontSize: 'ld.typography.size.body',
        lineHeight: 'ld.typography.lineHeight.body',
        motion: 'ld.motion.duration.fast',
      },
      props: [
        { name: 'variant', type: 'enum', required: false, values: ['compact', 'comfortable'] },
        { name: 'columns', type: 'slot', required: true },
        { name: 'rows', type: 'slot', required: true },
        { name: 'selectionMode', type: 'enum', required: false, values: ['none', 'single', 'multiple'] },
        { name: 'sortable', type: 'boolean', required: false },
        { name: 'loading', type: 'boolean', required: false },
        { name: 'empty', type: 'boolean', required: false },
        { name: 'onRowSelect', type: 'callback', required: false },
      ],
      a11y: {
        role: 'table',
        keyboard: ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', 'Space'],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
      notes: '表格只允许一个滚动容器；表头在滚动时保持可见但不能另起玻璃层。',
    },

    emptyState: {
      id: 'emptyState',
      layer: 'content',
      glassDepth: 0,
      interactive: false,
      variants: ['no-data', 'error', 'search-empty'],
      states: ['default'],
      tokenSlots: {
        text: 'ld.color.text.secondary',
        title: 'ld.color.text.primary',
        iconSize: 'ld.size.iconSizeLarge',
        gap: 'ld.space.s5',
        padding: 'ld.space.s9',
        fontSize: 'ld.typography.size.callout',
        radius: 'ld.radius.card',
      },
      props: [
        { name: 'kind', type: 'enum', required: true, values: ['no-data', 'error', 'search-empty'] },
        { name: 'title', type: 'string', required: true },
        { name: 'description', type: 'string', required: false },
        { name: 'action', type: 'slot', required: false },
      ],
      a11y: {
        role: 'status',
        keyboard: [],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },

    toast: {
      id: 'toast',
      layer: 'overlay',
      glassDepth: 1,
      interactive: false,
      variants: ['info', 'success', 'warning', 'danger'],
      states: ['default'],
      tokenSlots: {
        surface: 'ld.color.glass.overlay',
        radius: 'ld.radius.card',
        shadow: 'ld.shadow.popover',
        blur: 'ld.material.blur.popover',
        text: 'ld.color.text.primary',
        textSecondary: 'ld.color.text.secondary',
        success: 'ld.color.status.success',
        warning: 'ld.color.status.warning',
        danger: 'ld.color.status.danger',
        info: 'ld.color.status.info',
        padding: 'ld.space.s5',
        gap: 'ld.space.s4',
        motion: 'ld.motion.duration.base',
        layer: 'ld.layer.toast',
      },
      props: [
        { name: 'tone', type: 'enum', required: true, values: ['info', 'success', 'warning', 'danger'] },
        { name: 'message', type: 'string', required: true },
        { name: 'actionLabel', type: 'string', required: false },
      ],
      a11y: {
        role: 'status',
        keyboard: [],
        focusTrap: false,
        announce: 'polite',
        reducedMotion: 'required',
        targetSizeToken: target,
      },
    },
  },
} as const satisfies UiContract;

export type UiComponentId = keyof typeof uiContract.components;

// stitch 交付时必须按这些文件名出组件图；与 docs/stitch/handoff.json 交叉校验。
// 这些 shot 是状态/变体的交集，不要求把每个 variant×state 全排列都画出来。
export const handoffShots = {
  windowFrame: ['default', 'inactive'],
  glassPanel: ['default'],
  toolbar: ['default'],
  sidebar: ['default', 'collapsed'],
  commandPalette: ['default', 'empty'],
  dataCard: ['default', 'loading', 'empty', 'error'],
  chart: ['default', 'loading', 'empty', 'error'],
  table: ['default', 'loading', 'empty', 'error'],
  button: ['default', 'hover', 'active', 'focus-visible', 'disabled', 'loading'],
  statusPill: ['success', 'warning', 'danger', 'info', 'neutral'],
  textField: ['default', 'focus-visible', 'error', 'disabled'],
  dialog: ['default', 'destructive'],
  emptyState: ['no-data', 'error'],
  toast: ['info', 'success', 'warning', 'danger'],
} as const satisfies Readonly<Record<UiComponentId, readonly string[]>>;
