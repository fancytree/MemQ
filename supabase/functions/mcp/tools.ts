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

import { McpServer, ResourceTemplate } from 'npm:@modelcontextprotocol/server@^2.0.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { memqTools, Shown, type MemqViewName } from '../_shared/memqTools.ts';
import { memqIcon } from '../_shared/memqViews.ts';

/** The pages for the views, by name: one self-contained HTML document each. */
export type MemqViews = Partial<Record<MemqViewName, string>>;

/** What MCP Apps calls a page a host may draw in a conversation. */
export const VIEW_MIME = 'text/html;profile=mcp-app';
/** A short digest of a page (FNV-1a), for its address. */
function digest(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
/** Where a page is found. Hosts may keep a page by its address, so the address
 *  carries a digest of the page: a changed page is a new address, not a stale copy. */
export const viewUri = (name: MemqViewName, html: string) => `ui://memq/${name}/${digest(html)}`;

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
/** Where the pages may load pictures from: the origin of the person's private
 *  cover pictures, which a view shows through short-lived signed links. */
export type MemqViewOptions = { pictureOrigin?: string };
const pageMeta = (options: MemqViewOptions) => {
  const domains = options.pictureOrigin ? [new URL(options.pictureOrigin).origin] : [];
  // MCP Apps names it under ui; ChatGPT reads its own key as well.
  return {
    ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: domains } },
    'openai/widgetCSP': { connect_domains: [], resource_domains: domains },
  };
};

export function createMemqServer(supabase: SupabaseClient, userId: string, views: MemqViews = {}, options: MemqViewOptions = {}) {
  // The icon is how a host shows MemQ in its list of connections rather than a
  // letter in a square. Embedded, because a host may not fetch one from a URL.
  const server = new McpServer({
    name: 'MemQ', title: 'MemQ', version: '0.3.0',
    icons: [{ src: memqIcon, mimeType: 'image/png', sizes: ['128x128'] }],
  });
  for (const name of Object.keys(views) as MemqViewName[]) {
    const html = views[name] as string;
    // The host draws the frame, so the page draws none of its own.
    const read = async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: VIEW_MIME, text: html, _meta: pageMeta(options) }] });
    // Listed under its current address only. But any version of the address is
    // read as today's page, and so is the address from before addresses carried
    // a version: a host still holding an older tool list gets the page as it is
    // now, never "not found".
    server.registerResource(`memq-${name}`, new ResourceTemplate(`ui://memq/${name}/{version}`, {
      list: () => ({ resources: [{ uri: viewUri(name, html), name: `memq-${name}`, mimeType: VIEW_MIME }] }),
    }), { mimeType: VIEW_MIME }, read);
    server.registerResource(`memq-${name}-unversioned`, new ResourceTemplate(`ui://memq/${name}`, { list: undefined }), { mimeType: VIEW_MIME }, read);
  }
  for (const tool of memqTools(supabase, userId)) {
    const ui: Record<string, unknown> = {};
    if (tool.view && views[tool.view]) ui.resourceUri = viewUri(tool.view, views[tool.view] as string);
    if (tool.savedIn && views[tool.savedIn]) ui.visibility = ['app'];
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input,
      annotations: tool.annotations,
      // ChatGPT fills these arguments with files from the conversation, such as
      // an image it generated. Other hosts ignore the key.
      ...(Object.keys(ui).length || tool.fileParams ? { _meta: { ...(Object.keys(ui).length ? { ui } : {}), ...(tool.fileParams ? { 'openai/fileParams': tool.fileParams } : {}) } } : {}),
    }, async (args: unknown) => result(await tool.run(args)));
  }
  return server;
}
