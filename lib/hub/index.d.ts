import type { DshContext, PluginConfig } from './host/types.js';
export declare const name: "dsh-suite-hub";
export declare const inject: string[];
export declare const Config: unknown;
export declare function apply(ctx: DshContext, config: PluginConfig): void;
declare const _default: {
    name: "dsh-suite-hub";
    inject: string[];
    Config: unknown;
    apply: typeof apply;
};
export default _default;
