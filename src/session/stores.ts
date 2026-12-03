import { createAddedProjectsStore, deviceAddedProjects } from "./addedProjects";
import type { AddedProjectsStore } from "./addedProjects";
import { createOnWallStore, deviceOnWallStore } from "./onWallStore";
import type { OnWallStore } from "./onWallStore";

/** The device-side state the live screen keeps beside the log source. */
export interface SessionStores {
  onWall: OnWallStore;
  added: AddedProjectsStore;
}

/** The signed-in default: on-wall moments and added projects survive a reload via localStorage. */
export const deviceStores: SessionStores = { onWall: deviceOnWallStore, added: deviceAddedProjects };

/** Stores that never touch the device: they live and die with the caller (Practice mode). */
export function memoryStores(): SessionStores {
  return { onWall: createOnWallStore(() => null), added: createAddedProjectsStore(() => null) };
}
