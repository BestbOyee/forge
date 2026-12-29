import type { EngineeringProject } from "@/types/project";
import demoProjectData from "./demo-project.json";
import { DEMO_PROJECT_ID } from "./config";

/**
 * Return a fresh copy of the prepared showcase project.
 * Loading this module is lazy so the large demo record stays out of the main
 * application bundle for guest and registered users.
 */
export function createDemoProject(): EngineeringProject {
  const project = JSON.parse(JSON.stringify(demoProjectData)) as EngineeringProject;
  project.id = DEMO_PROJECT_ID;
  return project;
}
