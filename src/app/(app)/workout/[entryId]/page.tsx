import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { LiveWorkout } from "./live-workout";

export default function WorkoutPage({ params }: PageProps<"/workout/[entryId]">) {
  return <Suspense fallback={<Spinner label="Loading workout" />}>{params.then(({ entryId }) => <LiveWorkout entryId={entryId} />)}</Suspense>;
}
