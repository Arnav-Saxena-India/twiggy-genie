import { Router } from "express";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import {
  addToCartSchema,
  groupItemParamsSchema,
  groupParamsSchema,
  guestSchema,
  lockGroupSchema,
} from "../schemas.js";
import {
  addGroupItem,
  endGroup,
  getHostGroup,
  removeGroupItem,
  setGroupLocked,
  signupGuest,
  startGroup,
  viewGroup,
} from "../services/groupService.js";

export const groupsRouter = Router();

// flag off = all of this is a 404
groupsRouter.use((_req, _res, next) => (config.ENABLE_GROUP ? next() : next("router")));

groupsRouter.post("/guest", async (req, res) => {
  res.status(201).json(await signupGuest(guestSchema.parse(req.body)));
});

groupsRouter.use(requireAuth);

// the host's own group
type HostGroup = { shareCode: string; status: string; expiresAt: Date };
const forHost = ({ shareCode, status, expiresAt }: HostGroup) => ({ shareCode, status, expiresAt });

groupsRouter.post("/", async (req, res) => {
  res.status(201).json({ group: forHost(await startGroup(req.user!)) });
});

groupsRouter.get("/mine", async (req, res) => {
  const group = await getHostGroup(req.user!);
  res.json({ group: group && forHost(group) });
});

groupsRouter.put("/mine", async (req, res) => {
  const { locked } = lockGroupSchema.parse(req.body);
  res.json({ group: forHost(await setGroupLocked(req.user!, locked)) });
});

groupsRouter.delete("/mine", async (req, res) => {
  await endGroup(req.user!);
  res.json({ group: null });
});

// friends with the link
groupsRouter.get("/:shareCode", async (req, res) => {
  const { shareCode } = groupParamsSchema.parse(req.params);
  res.json({ group: await viewGroup(req.user!, shareCode) });
});

groupsRouter.post("/:shareCode/items", async (req, res) => {
  const { shareCode } = groupParamsSchema.parse(req.params);
  const { dishId, qty } = addToCartSchema.parse(req.body);
  res.json({ group: await addGroupItem(req.user!, shareCode, dishId, qty) });
});

groupsRouter.delete("/:shareCode/items/:itemId", async (req, res) => {
  const { shareCode, itemId } = groupItemParamsSchema.parse(req.params);
  res.json({ group: await removeGroupItem(req.user!, shareCode, itemId) });
});
