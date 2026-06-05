import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { useEffect } from "react";
import Conversations from "./pages/Conversations";
import ConversationDetail from "./pages/ConversationDetail";
import CodeEditor from "./pages/CodeEditor";
import UrlScanner from "./pages/UrlScanner";
import RepoScanner from "./pages/RepoScanner";
import AppLayout from "./components/layout/AppLayout";

const queryClient = new QueryClient();

function Home() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/conversations");
  }, [setLocation]);
  
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground">
      <div className="text-center">
        <h1 className="text-xl font-mono text-muted-foreground">Initializing SecureForge...</h1>
      </div>
    </div>
  );
}

function Router() {
  return (
    <AppLayout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/conversations" component={Conversations} />
        <Route path="/conversations/:id" component={ConversationDetail} />
        <Route path="/editor" component={CodeEditor} />
        <Route path="/scanner" component={UrlScanner} />
        <Route path="/repo-scanner" component={RepoScanner} />
        <Route component={NotFound} />
      </Switch>
    </AppLayout>
  );
}

function App() {
  useEffect(() => {
    // Force dark mode
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
