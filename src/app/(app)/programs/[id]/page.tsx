import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { ProgramDetail } from "./program-detail";

export default function ProgramPage({ params }: PageProps<"/programs/[id]">) {
  return <Suspense fallback={<Spinner />}>{params.then(({ id }) => <ProgramDetail id={id} />)}</Suspense>;
}
