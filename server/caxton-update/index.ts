export {
  getCaxtonHome,
  inspectCaxtonLayout,
  isMarketplaceInstall,
  type CaxtonLayoutInfo,
} from "./layout";
export {
  fetchLatestCaxtonRelease,
  getUpdateRepo,
  type CaxtonReleaseInfo,
} from "./github-releases";
export { readUpdateState, writeUpdateState, type CaxtonUpdateState } from "./state";
export {
  isCaxtonUpdateJobRunning,
  refreshLatestReleaseCheck,
  startCaxtonUpdateJob,
} from "./job";
