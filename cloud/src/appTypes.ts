/** Types shared by the cloud server's route files. */
import { type AuthClaims, type WorkerEnv } from "./env";

export type AppEnvironment = { Bindings: WorkerEnv; Variables: { auth: AuthClaims } };
