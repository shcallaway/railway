// The Railway standard, in one place. README.md describes it; this file enforces it.
// Derived from what the common, working services already do (see README "Where this came from").

/** Builder every service uses: the repo Dockerfile, never Railpack/Nixpacks. */
export const BUILDER = "DOCKERFILE";

/** Healthcheck endpoint every HTTP service serves. */
export const HEALTHCHECK_PATH = "/health";

/** Restart policies in use today; a service must pick one explicitly. */
export const RESTART_POLICIES = ["ALWAYS", "ON_FAILURE"] as const;

/** Config-as-code file names Railway reads. */
export const CONFIG_FILES = ["railway.json", "railway.toml"] as const;

/** File an adopting repo may use to record deliberate, reasoned deviations. */
export const EXCEPTIONS_FILE = "railway-standard.json";

export const RULES = {
  "config-present":
    "Every repo that deploys to Railway keeps its service settings in railway.json or railway.toml.",
  builder: `build.builder is ${BUILDER} (the repo Dockerfile, so the pinned image is what runs).`,
  "dockerfile-exists":
    "build.dockerfilePath (default: Dockerfile) points at a file that exists.",
  "healthcheck-path": `deploy.healthcheckPath is ${HEALTHCHECK_PATH}.`,
  "restart-policy": `deploy.restartPolicyType is set to one of ${RESTART_POLICIES.join(", ")}.`,
  "dockerfile-pinned":
    "Every FROM in every Dockerfile pins its image by digest (tag@sha256:...).",
} as const;

export type RuleId = keyof typeof RULES;
