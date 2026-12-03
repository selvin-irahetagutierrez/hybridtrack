import { Suspense } from "react";
import { AppProvider } from "@/components/app-provider";
import { AppFrame } from "@/components/app-frame";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense>
      <AppProvider>
        <AppFrame>{children}</AppFrame>
      </AppProvider>
    </Suspense>
  );
}
