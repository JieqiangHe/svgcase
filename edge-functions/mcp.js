// EdgeOne Pages requires a .js entry point. Keep the handler in portable ESM.
import { onRequest as handle } from '../mcp/edge.mjs';

export async function onRequest(context) {
  return handle(context);
}
