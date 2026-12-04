import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const execFileAsync = promisify(execFile);

export const DEFAULT_BOTTLE_NAME = "Cerberus Bottle";

export const CROSSOVER_FEED_URL =
  "https://www.codeweavers.com/xml/versions/cxmac.xml";
