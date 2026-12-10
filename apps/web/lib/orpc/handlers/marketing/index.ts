import "server-only";
import * as ads from "./ads";
import * as affiliatesHandlers from "./affiliates";
import * as brandBoards from "./brand-boards";
import * as countdownTimers from "./countdown-timers";
import * as credentials from "./credentials";
import { emails } from "@/features/emails/server";
import * as snippets from "./snippets";
import * as social from "./social";
import * as triggerLinks from "./trigger-links";

export const marketing = {
  snippets,
  triggerLinks,
  countdownTimers,
  brandBoards,
  emails,
  socialPlanner: social,
  adManager: ads,
  affiliates: affiliatesHandlers,
  credentials: {
    list: credentials.list,
    remove: credentials.remove,
  },
  emailProviders: credentials.emailProviders,
  connectEmailProvider: credentials.connectEmailProvider,
};
