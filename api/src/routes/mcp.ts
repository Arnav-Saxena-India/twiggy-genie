import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Router } from "express";
import { createMcpServer } from "../mcp/server.js";
import { requireAuth } from "../middleware/auth.js";

export const mcpRouter = Router();

// New MCP server for every request, so nothing is shared between users.
mcpRouter.all("/", requireAuth, async (req, res) => {
  const handler = createMcpHandler(() => createMcpServer(req.user!));
  await toNodeHandler(handler)(req, res, req.body);
});
