import type { PrepareGameTask } from "@main/services/agent/tasks/prepare-game-task";
import { db } from "../level";

export const agentTasksSublevel = db.sublevel<string, PrepareGameTask>("agentTasks", {
  valueEncoding: "json",
});
