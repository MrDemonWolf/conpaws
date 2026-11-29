import { z } from "zod";

export const adminEmailAddress = z.email().max(254).toLowerCase();
