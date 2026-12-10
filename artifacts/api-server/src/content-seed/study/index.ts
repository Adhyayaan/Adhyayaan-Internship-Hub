import { foundations } from "./foundations.ts";
import { fieldwork } from "./fieldwork.ts";
import { reporting } from "./reporting.ts";
import { extension } from "./extension.ts";

export const communityChapters = [...foundations, ...fieldwork, ...reporting, ...extension];
