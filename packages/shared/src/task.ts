import { z } from "zod";
import { taskCategorySchema, taskPointsResultSchema } from "./gamification.js";
import { memberSchema } from "./household.js";

export const TASK_TYPES = ["simple", "compound"] as const;
export const taskTypeSchema = z.enum(TASK_TYPES);

export const TASK_STATUSES = ["active", "completed", "archived"] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);

export const taskSchema = z.object({
  id: z.string().uuid(),
  householdId: z.string().uuid(),
  title: z.string().min(1).max(120),
  category: taskCategorySchema,
  type: taskTypeSchema,
  basePoints: z.number().int().min(1).max(1000),
  status: taskStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const taskLogSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  memberId: z.string().uuid(),
  pointsEarned: z.number().int().nonnegative(),
  coinsEarned: z.number().int().nonnegative(),
  completedAt: z.string().datetime(),
});

export const createTaskInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: taskCategorySchema,
  basePoints: z.number().int().min(1).max(1000),
  type: taskTypeSchema.default("simple"),
});

export const updateTaskInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    category: taskCategorySchema.optional(),
    basePoints: z.number().int().min(1).max(1000).optional(),
    type: taskTypeSchema.optional(),
    status: taskStatusSchema.optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided",
  });

export const listTasksQuerySchema = z.object({
  category: taskCategorySchema.optional(),
  status: taskStatusSchema.default("active"),
});

export const taskResponseSchema = z.object({
  task: taskSchema,
});

export const taskListResponseSchema = z.object({
  tasks: z.array(taskSchema),
});

export const completeTaskResponseSchema = z.object({
  task: taskSchema,
  taskLog: taskLogSchema,
  points: taskPointsResultSchema,
  member: memberSchema,
});

export type TaskType = z.infer<typeof taskTypeSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type Task = z.infer<typeof taskSchema>;
export type TaskLog = z.infer<typeof taskLogSchema>;
export type CreateTaskInput = z.input<typeof createTaskInputSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskInputSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type TaskResponse = z.infer<typeof taskResponseSchema>;
export type TaskListResponse = z.infer<typeof taskListResponseSchema>;
export type CompleteTaskResponse = z.infer<typeof completeTaskResponseSchema>;
