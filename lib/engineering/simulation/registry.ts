import type { SimulationModule } from "@/types/engineering";

/**
 * Phase 1 simulation registry.
 *
 * No simulation modules are registered yet. Phase 2+ modules (for example
 * 3D visualisation, airflow, or circuit checks) will implement
 * `SimulationModule` and register here.
 */
const modules = new Map<string, SimulationModule>();

export function registerSimulationModule(module: SimulationModule): void {
  if (modules.has(module.id)) {
    throw new Error(`Simulation module "${module.id}" is already registered.`);
  }
  modules.set(module.id, module);
}

export function listSimulationModules(): SimulationModule[] {
  return Array.from(modules.values());
}

export function getSimulationModule(id: string): SimulationModule | null {
  return modules.get(id) ?? null;
}
