import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Router } from "express";
import { createMcpServer } from "../mcp/server.js";
import { requireAuth } from "../middleware/auth.js";

export const mcpRouter = Router();

// Every request gets its own MCP server for the user in its token, so nothing is shared
// between users and nothing is lost when the API restarts.
mcpRouter.all("/", requireAuth, async (req, res) => {
  const handler = createMcpHandler(() => createMcpServer(req.user!));
  await toNodeHandler(handler)(req, res, req.body);
});
