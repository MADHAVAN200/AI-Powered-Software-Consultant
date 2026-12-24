export function all(sql: string, params?: unknown[]): Promise<any[]>;
export function get(sql: string, params?: unknown[]): Promise<any>;
export function run(sql: string, params?: unknown[]): Promise<{changes: number; lastID: number}>;
export function exec(sql: string): Promise<void>;
export function ensureIndexes(): Promise<void>;
export function transaction<T>(work: () => Promise<T>): Promise<T>;
export function inTransaction(): boolean;

export function closeDatabase(): Promise<void>;
