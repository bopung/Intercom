import type { Session } from "./rooms.js";

declare global {
  namespace Express {
    interface Request {
      session?: Session;
    }
  }
}

export {};
