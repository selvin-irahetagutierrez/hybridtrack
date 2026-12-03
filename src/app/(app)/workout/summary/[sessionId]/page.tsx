import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { WorkoutSummary } from "./workout-summary";

export default function SummaryPage({ params }: PageProps<"/workout/summary/[sessionId]">) {
  return <Suspense fallback={<Spinner />}>{params.then(({ sessionId }) => <WorkoutSummary sessionId={sessionId} />)}</Suspense>;
}
