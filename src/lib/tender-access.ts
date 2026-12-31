import { sql } from "drizzle-orm";
import { routeTenders as t } from "@/db/schema";
export function availableTo(id: string) {
  return sql`${t.status}='open' AND (${t.invited} IS NULL OR ${id}::uuid=ANY(${t.invited}))`;
}
