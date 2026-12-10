// LiquidDesk 模块框架契约（v0.1.0，framework contractVersion 2）
// 目标：后期按实际情况增加 feature 模块，不改 core shell；模块只通过 manifest 与扩展点接入。
// 本文件只含类型/常量，不含运行时实现；运行时 loader 在 ModuleRuntimeRegistration。
// 校验：node --no-warnings scripts/validate-modules.mjs

export const MODULE_FRAMEWORK_VERSION = 2;

export type ModuleKind = 'core' | 'feature' | 'theme' | 'integration';

export type ModulePermission =
  | 'state:read'
  | 'state:write'
  | 'window:create'
  | 'window:control'
  | 'ui:slot'
  | 'command:register'
  | 'network'
  | 'fs:userData'
  | 'clipboard'
  | 'native:glass';

export const MODULE_PERMISSIONS: readonly ModulePermission[] = [
  'state:read',
  'state:write',
  'window:create',
  'window:control',
  'ui:slot',
  'command:register',
  'network',
  'fs:userData',
  'clipboard',
  'native:glass',
];

export type ActivationEvent = 'onStartup' | 'onWindow' | 'onCommand' | 'onDemand';

export type ExtensionPoint =
  | 'route'
  | 'slot'
  | 'command'
  | 'panel'
  | 'settings'
  | 'service'
  | 'event'
  | 'window';

export const EXTENSION_POINTS: readonly ExtensionPoint[] = [
  'route',
  'slot',
  'command',
  'panel',
  'settings',
  'service',
  'event',
  'window',
];

export type SlotId = 'nav' | 'toolbar' | 'sidebar' | 'statusbar';
export const SLOT_IDS: readonly SlotId[] = ['nav', 'toolbar', 'sidebar', 'statusbar'];

export interface ModuleDependency {
  readonly id: string;
  readonly range: string; // "*" | exact | "^x.y.z" | "~x.y.z" | ">=x.y.z"
  readonly optional?: boolean;
}

export interface RouteContribution {
  readonly id: string;
  readonly role: 'main' | 'panel';
  readonly loaderId: string;
}

export interface SlotContribution {
  readonly id: string;
  readonly slot: SlotId;
  readonly order: number;
  readonly loaderId: string;
}

export interface CommandContribution {
  readonly id: string;
  readonly title: string;
  readonly shortcut?: string;
  readonly loaderId: string;
}

export interface PanelContribution {
  readonly id: string;
  readonly title: string;
  readonly windowId: string;
  readonly loaderId: string;
}

export interface SettingsContribution {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly loaderId: string;
}

export interface ServiceContribution {
  readonly token: string; // `${domain}.${name}`
  readonly lifetime: 'singleton' | 'window' | 'transient';
}

export interface EventContribution {
  readonly type: string;
  readonly direction: 'subscribe' | 'publish';
}

export interface WindowContribution {
  readonly id: string;
  readonly role: 'main' | 'panel' | 'dialog' | 'utility';
  readonly routeId: string;
}

export interface ModuleContributions {
  readonly routes: readonly RouteContribution[];
  readonly slots: readonly SlotContribution[];
  readonly commands: readonly CommandContribution[];
  readonly panels: readonly PanelContribution[];
  readonly settings: readonly SettingsContribution[];
  readonly services: readonly ServiceContribution[];
  readonly events: readonly EventContribution[];
  readonly windows: readonly WindowContribution[];
}

export interface ModuleManifest {
  readonly id: string; // kind.slug，例如 feature.sessions
  readonly name: string;
  readonly version: string; // semver
  readonly contractVersion: number;
  readonly kind: ModuleKind;
  readonly entry: Partial<Record<'main' | 'preload' | 'renderer', string>>;
  readonly dependsOn: readonly ModuleDependency[];
  readonly provides: readonly string[];
  readonly requires: readonly string[];
  readonly activation: readonly ActivationEvent[];
  readonly permissions: readonly ModulePermission[];
  readonly contributes: ModuleContributions;
  readonly restorableWindows?: readonly string[];
  readonly featureFlag?: string;
  readonly required?: boolean;
}

export interface ModuleRuntimeRegistration {
  readonly manifest: ModuleManifest;
  // manifest 必须 JSON-safe；函数只允许在这里，由 main/renderer 的注册表持有。
  readonly loaders: Readonly<Record<string, () => Promise<unknown>>>;
  register(ctx: ModuleContext): void | Promise<void>;
  activate?(ctx: ModuleContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

export interface ModuleContext {
  readonly moduleId: string;
  readonly services: {
    resolve<T>(token: string): T;
    tryResolve<T>(token: string): T | undefined;
  };
  readonly events: {
    publish(type: string, payload: unknown): void;
    subscribe(type: string, handler: (payload: unknown) => void): () => void;
  };
  readonly windows: {
    open(contributionId: string): Promise<void>;
    close(windowId: string): Promise<void>;
  };
  readonly logger: {
    debug(message: string, fields?: Readonly<Record<string, unknown>>): void;
    info(message: string, fields?: Readonly<Record<string, unknown>>): void;
    warn(message: string, fields?: Readonly<Record<string, unknown>>): void;
    error(message: string, fields?: Readonly<Record<string, unknown>>): void;
  };
}

export interface ResolvedModuleGraph {
  readonly order: readonly string[];
  readonly isolatedOptional: readonly string[];
  readonly warnings: readonly string[];
}

/** 贡献点的全局键：模块内 id 只保证局部唯一，shell 用这个键做冲突检测。 */
export function contributionKey(moduleId: string, localId: string): string {
  return `${moduleId}/${localId}`;
}
