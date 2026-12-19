import { z } from "zod";
import timelineJson from "../../../data/timeline.chua-mot-cot.json";
import khueVanCacTimelineJson from "../../../data/timeline.khue-van-cac.json";
import thapRuaTimelineJson from "../../../data/timeline.thap-rua.json";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { BilingualSchema } from "./schema";

export const TimelineEventSchema = z.object({
  id: z.string().min(1),
  year: z.number(),
  label: BilingualSchema,
  caption: BilingualSchema,
  sourceIds: z.array(z.string().min(1)),
});

export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

/**
 * Raw timeline files keyed by monument id. Wave 2 adds a monument by
 * importing its `data/timeline.<id>.json` and listing it here.
 */
const RAW_TIMELINES: Readonly<Record<string, unknown>> = {
  "chua-mot-cot": timelineJson,
  "khue-van-cac": khueVanCacTimelineJson,
  "thap-rua": thapRuaTimelineJson,
};

const timelineCache = new Map<string, TimelineEvent[]>();

/** The monument's history, read as plain text by the "Thông tin" sheet. */
export function getTimelineEvents(
  monumentId: string = ACTIVE_MONUMENT.id,
): TimelineEvent[] {
  const cached = timelineCache.get(monumentId);
  if (cached !== undefined) {
    return cached;
  }
  const raw = RAW_TIMELINES[monumentId];
  if (raw === undefined) {
    const known = Object.keys(RAW_TIMELINES).join(", ");
    throw new Error(
      `Unknown monument timeline "${monumentId}"; known timelines: ${known}`,
    );
  }
  const events = TimelineEventSchema.array().parse(raw);
  timelineCache.set(monumentId, events);
  return events;
}
