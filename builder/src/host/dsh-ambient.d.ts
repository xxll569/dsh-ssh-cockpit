declare module '@deepseek-ai/cordis' {
  export interface Context {
    effect(fn: () => (() => void) | void, label?: string): () => void
    get(service: 'webServer'): {
      registerUpgrade(route: {
        path: string
        handler: (
          req: import('node:http').IncomingMessage,
          socket: import('node:stream').Duplex,
          head: Buffer,
        ) => void
      }): () => void
    } | undefined
    tools: {
      register(def: import('@deepseek-ai/dsh-tools').ToolDefinition): () => void
    }
    connection: {
      fetch: {
        register(route: {
          path: string
          methods: readonly ('GET' | 'HEAD' | 'POST')[]
          requestBody: 'buffered' | 'streaming'
          fetch: (request: Request) => Promise<Response>
        }): () => Promise<void>
      }
      admit(req: import('node:http').IncomingMessage):
        | { peer: unknown }
        | { rejection: number }
      admitConnection(req: import('node:http').IncomingMessage):
        | { release: () => Promise<void> }
        | { rejection: number }
    }
    systemPrompt: {
      section(opts: { name: string; order: number; text: string }): () => void
    }
  }
}

declare module '@deepseek-ai/dsh-client-connection' {}
declare module '@deepseek-ai/dsh-host-webserver' {}
declare module '@deepseek-ai/dsh-system-prompt' {}

declare module '@deepseek-ai/dsh-tools' {
  export interface ToolRunContext {
    readonly agent?: unknown
    readonly signal: AbortSignal
  }
  export interface ToolDefinition {
    readonly name: string
    readonly description: string
    readonly parameters: Record<string, unknown>
    readonly output: {
      readonly schema: Record<string, unknown>
      render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
    }
    isConcurrencySafe?(args: unknown): boolean
    execute(args: unknown, exec: ToolRunContext): Promise<unknown>
  }
}
