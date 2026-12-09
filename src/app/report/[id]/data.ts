import "server-only";
import { cache } from "react";
import { getReportSnapshot } from "@/lib/report/store";

/** One read per request, shared by the page, its metadata and nothing else. */
export const loadReport = cache(getReportSnapshot);
