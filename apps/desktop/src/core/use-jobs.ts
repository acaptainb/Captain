import { useEffect, useState } from "react";
import type { JobRecord } from "./jobs";
import { useServices } from "./services";

/** Live list of jobs (newest first). */
export function useJobs(): JobRecord[] {
  const { jobs } = useServices();
  const [list, setList] = useState<JobRecord[]>(() => jobs.list());
  useEffect(() => jobs.subscribe(setList), [jobs]);
  return list;
}
