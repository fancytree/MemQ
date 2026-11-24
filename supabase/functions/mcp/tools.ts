/**
 * The MCP transport for the MemQ tool surface.
 *
 * The surface itself lives in `_shared/memqTools.ts`, with no transport attached,
 * because the in-app AI chat needs the same tools and neither side should own them.
 * All this file does is register them on an McpServer and put each result on the
 * wire as MCP content.
 *
 * It is also where a view becomes something a host can draw. The surface only
 * names a view; here the name turns into an MCP Apps resource and the metadata
 * that ties a tool to it. That is said here and not there because it is a fact
 * about this protocol, not about MemQ's tools.
 */

import { McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { memqTools, Shown, type MemqViewName } from '../_shared/memqTools.ts';

/** The pages for the views, by name: one self-contained HTML document each. */
export type MemqViews = Partial<Record<MemqViewName, string>>;

/** What MCP Apps calls a page a host may draw in a conversation. */
export const VIEW_MIME = 'text/html;profile=mcp-app';
export const viewUri = (name: MemqViewName) => `ui://memq/${name}`;

/** A result on the wire. What the model reads is always text. What a view draws
 *  from travels beside it as structured content, which a host that draws nothing
 *  can ignore without losing anything the model needed. */
const result = (value: unknown) => value instanceof Shown
  ? { content: [{ type: 'text' as const, text: JSON.stringify(value.forModel) }], structuredContent: value.forView }
  : { content: [{ type: 'text' as const, text: JSON.stringify(value) }] };

/**
 * With no views, every tool is offered to the model and the conversation is text:
 * the model drafts, asks, and then saves. With views, a drafting tool carries the
 * page that shows its draft, and the tools that change anything are marked for
 * the view alone, so in a host that honours it nothing is written or deleted
 * except by the person's own press.
 *
 * That marking is a request to the host, not something this server can enforce:
 * a call arrives the same whoever started it. It is only made when there are
 * views, because without one there would be nothing left that could save.
 */
export function createMemqServer(supabase: SupabaseClient, userId: string, views: MemqViews = {}) {
  const server = new McpServer({ name: 'MemQ', version: '0.3.0' });
  const drawn = Object.keys(views) as MemqViewName[];
  for (const name of drawn) {
    const html = views[name] as string;
    server.registerResource(`memq-${name}`, viewUri(name), { mimeType: VIEW_MIME }, async (uri: URL) => ({
      contents: [{ uri: uri.href, mimeType: VIEW_MIME, text: html }],
    }));
  }
  for (const tool of memqTools(supabase, userId)) {
    const ui: Record<string, unknown> = {};
    if (tool.view && views[tool.view]) ui.resourceUri = viewUri(tool.view);
    if (tool.audience === 'view' && drawn.length) ui.visibility = ['app'];
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input,
      annotations: tool.annotations,
      ...(Object.keys(ui).length ? { _meta: { ui } } : {}),
    }, async (args: unknown) => result(await tool.run(args)));
  }
  return server;
}
