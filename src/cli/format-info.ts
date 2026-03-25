import type { GatewaySnapshot } from "../gateway/state.js";
import type { AgentRun } from "../gateway/tracker.js";

export function formatInfo(snap: GatewaySnapshot): string {
  const lines: string[] = [];

  lines.push("Woclaw Gateway");
  lines.push(`  Status     running (pid ${snap.process.pid})`);
  lines.push(`  Uptime     ${formatUptime(snap.process.uptimeSeconds)}`);
  lines.push(`  Memory     ${snap.process.memoryMB} MB RSS`);
  lines.push("");

  lines.push("Channels");
  if (snap.channels.length === 0) {
    lines.push("  (none)");
  } else {
    for (const ch of snap.channels) {
      lines.push(`  ${ch.name.padEnd(12)} ● ${ch.status}`);
    }
  }
  lines.push("");

  lines.push("Agent Config");
  lines.push(`  Model      ${snap.config.model}`);
  if (snap.config.providerBaseUrl) {
    lines.push(
      `  Provider   ${snap.config.providerStyle ?? "unknown"} (${snap.config.providerBaseUrl})`,
    );
  }
  lines.push(`  Tools      ${snap.agent.toolCount} registered`);
  if (snap.agent.mcpServers.length > 0) {
    lines.push(`  MCP        ${snap.agent.mcpServers.join(", ")}`);
  }
  lines.push("");

  lines.push(`Sessions (${snap.sessions.total} total)`);
  if (snap.sessions.list.length === 0) {
    lines.push("  (none)");
  } else {
    lines.push(
      "  " +
        "ID".padEnd(14) +
        "Type".padEnd(16) +
        "Messages".padEnd(12) +
        "Last Active",
    );
    for (const s of snap.sessions.list) {
      lines.push(
        "  " +
          s.id.slice(0, 12).padEnd(14) +
          (s.agentType ?? "-").padEnd(16) +
          String(s.messageCount).padEnd(12) +
          formatTimeAgo(s.lastActive),
      );
    }
  }
  lines.push("");

  const activeRuns = snap.runs.active;
  lines.push(`Active Runs (${activeRuns.length})`);
  if (activeRuns.length === 0) {
    lines.push("  (none)");
  } else {
    const roots = activeRuns.filter((r) => !r.parentRunId);
    const children = activeRuns.filter((r) => r.parentRunId);

    for (const root of roots) {
      lines.push(formatRunLine(root, "  "));
      const kids = children.filter((c) => c.parentRunId === root.id);
      for (const kid of kids) {
        lines.push(formatRunLine(kid, "    └─ "));
      }
    }

    const orphanChildren = children.filter(
      (c) => !roots.some((r) => r.id === c.parentRunId),
    );
    for (const orphan of orphanChildren) {
      lines.push(formatRunLine(orphan, "  "));
    }
  }
  lines.push("");

  lines.push(
    `Sub-Agent Types (${snap.subAgentTypes.length} registered)`,
  );
  if (snap.subAgentTypes.length === 0) {
    lines.push("  (none)");
  } else {
    for (const sa of snap.subAgentTypes) {
      lines.push(`  ${sa.name.padEnd(12)} ${sa.description.slice(0, 60)}`);
    }
  }
  lines.push("");

  const recent = snap.runs.recentHistory;
  lines.push(`Recent Runs (${recent.length})`);
  if (recent.length === 0) {
    lines.push("  (none)");
  } else {
    const show = recent.slice(0, 10);
    for (const r of show) {
      const duration = r.endedAt
        ? `${((new Date(r.endedAt).getTime() - new Date(r.startedAt).getTime()) / 1000).toFixed(1)}s`
        : "?";
      lines.push(
        `  ${r.type.padEnd(10)} ${r.status.padEnd(12)} ${duration.padEnd(8)} session:${r.sessionId.slice(0, 8)}`,
      );
    }
    if (recent.length > 10) {
      lines.push(`  ... and ${recent.length - 10} more`);
    }
  }

  return lines.join("\n");
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

function formatTimeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 5) return "now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function formatRunLine(run: AgentRun, prefix: string): string {
  const elapsed = ((Date.now() - new Date(run.startedAt).getTime()) / 1000).toFixed(1);
  let detail = run.status;
  if (run.currentTool) detail += ` (${run.currentTool})`;
  const taskLabel = run.task ? `  task: "${run.task.slice(0, 40)}"` : "";
  return `${prefix}${run.type.padEnd(10)} session:${run.sessionId.slice(0, 8)}  ${detail}  ${elapsed}s${taskLabel}`;
}
