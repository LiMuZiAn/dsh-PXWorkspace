/**
 * 资产脱敏：把「提供方这台机器」的绝对路径换成占位符。
 *
 * 为什么需要：知识库条目的正文、工作流的阶段详情、预设的提示词里，
 * 都可能写着 `C:\Users\LiAn\...`、`D:\UnityREG\虚拟仿真开发\知识库` 这类本机路径。
 * 这些内容会原样发给局域网里的同事——路径本身不敏感，但会把
 * 「谁的机器、什么目录结构」暴露出去，而且同事照着这个路径找不到东西。
 *
 * 这里只做一件事：把已知的本机路径前缀替换成 `<producer-home>` / `<producer-kb>` 之类的占位符，
 * 同事看到的是「这是提供方机器上的路径」，而不是一条会误导人的死链。
 */
export declare const HOME_MARK = "<producer-home>";
export declare const KB_MARK = "<producer-kb>";
export declare const ROOT_MARK = "<producer-path>";
export declare function redactText(text: string): string;
export declare function redactDeep(value: unknown, depth?: number): unknown;
/** 有没有真的替换过（用来在响应里标 `redacted`）。 */
export declare function containsLocalPath(value: unknown, depth?: number): boolean;
