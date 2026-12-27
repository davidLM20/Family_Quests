import {
  addTaskItemResponseSchema,
  completeTaskResponseSchema,
  createTaskInputSchema,
  createTaskItemInputSchema,
  listTasksQuerySchema,
  taskItemSchema,
  taskListResponseSchema,
  taskResponseSchema,
  taskSchema,
  toggleTaskItemInputSchema,
  toggleTaskItemResponseSchema,
  updateTaskInputSchema,
} from "@family-quests/shared";
import { Hono } from "hono";
import type { AuthVariables } from "../middleware/auth.js";
import {
  HouseholdMembershipRequiredError,
  TaskItemNotFoundError,
  TaskNotCompletableError,
  TaskNotFoundError,
  type TaskRepository,
} from "../repositories/task.js";

const taskIdSchema = taskSchema.shape.id;
const taskItemIdSchema = taskItemSchema.shape.id;

export function createTaskRoutes(taskRepo: TaskRepository) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get("/", async (c) => {
    const parsedQuery = listTasksQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json({ error: "Invalid task query parameters" }, 400);
    }

    const userId = c.get("userId");
    try {
      const tasks = await taskRepo.listByUserId(userId, parsedQuery.data);
      return c.json(taskListResponseSchema.parse({ tasks }), 200);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      throw error;
    }
  });

  router.post("/", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = createTaskInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid task payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const task = await taskRepo.createForUser(userId, parsed.data);
      return c.json(taskResponseSchema.parse({ task }), 201);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      throw error;
    }
  });

  router.patch("/:id", async (c) => {
    const parsedId = taskIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json({ error: "Invalid task id" }, 400);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = updateTaskInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid task update payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const task = await taskRepo.updateForUser(
        userId,
        parsedId.data,
        parsed.data,
      );
      return c.json(taskResponseSchema.parse({ task }), 200);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (error instanceof TaskNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof TaskNotCompletableError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  router.delete("/:id", async (c) => {
    const parsedId = taskIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json({ error: "Invalid task id" }, 400);
    }

    const userId = c.get("userId");
    try {
      const task = await taskRepo.archiveForUser(userId, parsedId.data);
      return c.json(taskResponseSchema.parse({ task }), 200);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (error instanceof TaskNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof TaskNotCompletableError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  router.post("/:id/complete", async (c) => {
    const parsedId = taskIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json({ error: "Invalid task id" }, 400);
    }

    const userId = c.get("userId");
    try {
      const result = await taskRepo.completeForUser(userId, parsedId.data);
      return c.json(completeTaskResponseSchema.parse(result), 201);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (error instanceof TaskNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof TaskNotCompletableError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  router.post("/:id/items", async (c) => {
    const parsedId = taskIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json({ error: "Invalid task id" }, 400);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = createTaskItemInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid task item payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const result = await taskRepo.addItemForUser(
        userId,
        parsedId.data,
        parsed.data,
      );
      return c.json(addTaskItemResponseSchema.parse(result), 201);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (error instanceof TaskNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof TaskNotCompletableError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  router.patch("/:id/items/:itemId", async (c) => {
    const parsedId = taskIdSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json({ error: "Invalid task id" }, 400);
    }

    const parsedItemId = taskItemIdSchema.safeParse(c.req.param("itemId"));
    if (!parsedItemId.success) {
      return c.json({ error: "Invalid task item id" }, 400);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = toggleTaskItemInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid task item toggle payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const result = await taskRepo.toggleItemForUser(
        userId,
        parsedId.data,
        parsedItemId.data,
        parsed.data,
      );
      return c.json(toggleTaskItemResponseSchema.parse(result), 200);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (
        error instanceof TaskNotFoundError ||
        error instanceof TaskItemNotFoundError
      ) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof TaskNotCompletableError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  return router;
}
