import { configureRangeStateDirectory } from "../../range-download-state";
import { SystemPath } from "../../../system-path";
import path from "node:path";

configureRangeStateDirectory(
  path.join(SystemPath.getPath("userData"), "DownloadRanges")
);
