import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { EditProgram } from "./edit-program";

export default function EditProgramPage({ params }: PageProps<"/programs/[id]/edit">) {
  return <Suspense fallback={<Spinner />}>{params.then(({ id }) => <EditProgram id={id} />)}</Suspense>;
}
