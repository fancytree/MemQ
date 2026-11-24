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
 * the model drafts, asks, and then saves. Each view that is supplied changes two
 * things: the tool that drafts for it carries the page that shows the draft, and
 * the tools that save from it are marked for the view alone, so in a host that
 * honours the mark that change is made only by the person's own press.
 *
 * The mark follows the view, one at a time, so a view can be added without taking
 * away the other flows before their own views exist. It is a request to the host,
 * not something this server can enforce: a call arrives the same whoever started it.
 */
export function createMemqServer(supabase: SupabaseClient, userId: string, views: MemqViews = {}) {
  const server = new McpServer({ name: 'MemQ', version: '0.3.0' });
  for (const name of Object.keys(views) as MemqViewName[]) {
    const html = views[name] as string;
    server.registerResource(`memq-${name}`, viewUri(name), { mimeType: VIEW_MIME }, async (uri: URL) => ({
      // The host draws the frame, so the page draws none of its own.
      contents: [{ uri: uri.href, mimeType: VIEW_MIME, text: html, _meta: { ui: { prefersBorder: true } } }],
    }));
  }
  for (const tool of memqTools(supabase, userId)) {
    const ui: Record<string, unknown> = {};
    if (tool.view && views[tool.view]) ui.resourceUri = viewUri(tool.view);
    if (tool.savedIn && views[tool.savedIn]) ui.visibility = ['app'];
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
