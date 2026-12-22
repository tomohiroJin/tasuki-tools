export {
  MAX_ITEMS,
  MAX_STEP_NAME,
  MAX_SCENARIO_TITLE,
  STEP_SEC_MIN,
  STEP_SEC_MAX,
  STEP_SEC_GRANULARITY,
  MAX_TOTAL_SEC,
  MIN_ROUNDS,
  MAX_ROUNDS,
  MAX_PLANNED_STEPS,
  MAX_STEP_BUDGET_SEC,
  UNDO_WINDOW_MS,
  EXTEND_MINUTES,
} from "./limits.js";
export type { ExtendMinutes } from "./limits.js";

export type {
  TimeoutBehavior,
  StepInput,
  ScenarioInput,
  PlannedStep,
  AgendaPhase,
  AgendaState,
  StepView,
  AgendaView,
  LastAdvance,
  UndoView,
} from "./types.js";

export { AGENDA_DOMAIN_ERROR_CODES } from "./errors.js";
export type { AgendaDomainErrorCode, AgendaError } from "./errors.js";

export { expand, totalPlannedSec, roundsOf, scenarioTotalSec, plannedStepCount, definitionOf } from "./scenario.js";

export { INITIAL_AGENDA_STATE, replaceScenario, start, next, undoAdvance, goBack, pause, resume, extend, setSkipped, reset, deadlineOf, advanceIfDue, toView } from "./agenda.js";

export { advanceView, budgetMs, plannedTotalMs, remainingMs, overrunMs, projectedEndMs, driftMs, summaryOf } from "./projection.js";
export type { SummaryRow, Summary } from "./projection.js";

export {
  ScenarioInputSchema,
  AgendaCommandSchema,
  AgendaFrameSchema,
  AgendaErrorFrameSchema,
  AGENDA_ERROR_CODES,
  hasControlChars,
} from "./schemas.js";
export type { AgendaCommand, AgendaErrorCode } from "./schemas.js";

export { agendaErrorMessageFor } from "./error-messages.js";
