import { randomUUID } from "crypto";

export interface ChatMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface Session {
  id: string;
  createdAt: Date;
  history: ChatMessage[];
  parentSessionId?: string;
  agentType?: string;
  title?: string;
  channel?: string;
}

export interface CreateSessionOptions {
  parentSessionId?: string;
  agentType?: string;
  channel?: string;
}

const sessions = new Map<string, Session>();

export function createSession(options?: CreateSessionOptions): Session {
  const session: Session = {
    id: randomUUID(),
    createdAt: new Date(),
    history: [],
    parentSessionId: options?.parentSessionId,
    agentType: options?.agentType,
    channel: options?.channel,
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(id: string): Session | undefined {
  return sessions.get(id);
}

export function listSessions(): Session[] {
  return Array.from(sessions.values());
}

export function resetSession(id: string): boolean {
  const session = sessions.get(id);
  if (!session) return false;
  session.history = [];
  return true;
}

export function appendHistory(id: string, message: ChatMessage): boolean {
  const session = sessions.get(id);
  if (!session) return false;
  if (message.role === "user" && !session.title) {
    session.title = message.content.slice(0, 50);
  }
  session.history.push(message);
  return true;
}

export function getOrCreateDefaultSession(): Session {
  const existing = listSessions();
  if (existing.length > 0) return existing[0];
  return createSession();
}
