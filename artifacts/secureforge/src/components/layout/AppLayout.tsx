import React from "react";
import Sidebar from "../sidebar/Sidebar";

interface AppLayoutProps {
  children: React.ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      <Sidebar />
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden relative border-l border-border bg-card">
        {children}
      </main>
    </div>
  );
}
