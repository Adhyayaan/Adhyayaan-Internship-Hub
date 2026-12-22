// Types for run-services.mjs, so TypeScript tests that start the split API are typechecked.
export declare const SERVICES: readonly string[];
export declare function createKeysDir(dir?: string): string;
export declare function startServices(options?: {
  basePort?: number;
  env?: Record<string, string | undefined>;
  quiet?: boolean;
  keysDir?: string;
  onLog?: (process: string, line: string) => void;
}): Promise<{
  gateway: string;
  ports: Record<string, number>;
  grpcPorts: Record<string, number>;
  keysDir: string;
  stopOne(name: string): Promise<void>;
  start(name: string): Promise<void>;
  restart(name: string): Promise<void>;
  stop(): Promise<void>;
}>;
