import { z } from "zod";
import timelineJson from "../../../data/timeline.chua-mot-cot.json";
import { BilingualSchema } from "./schema";

export const TimelineEventSchema = z.object({
  id: z.string().min(1),
  year: z.number(),
  label: BilingualSchema,
  caption: BilingualSchema,
  sourceIds: z.array(z.string().min(1)),
});

export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

let eventsCache: TimelineEvent[] | undefined;

/** The 1049 -> today history, read as plain text by the "Thông tin" sheet. */
export function getTimelineEvents(): TimelineEvent[] {
  if (eventsCache === undefined) {
    eventsCache = TimelineEventSchema.array().parse(timelineJson);
  }
  return eventsCache;
}
