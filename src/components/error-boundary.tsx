import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches render errors in a page (for example a query hook that throws) and
 * shows a recoverable card instead of unmounting the whole React tree.
 * Navigation resets the boundary through its `key`.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Page render failed", error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="content-container">
        <Card className="mx-auto max-w-lg">
          <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <div className="rounded-2xl bg-destructive/10 p-3.5 text-destructive">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {this.props.title ?? "This page could not load"}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                An unexpected error happened while showing this page. Your session is still
                active.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={this.handleReset}>
                <RotateCcw className="h-4 w-4" /> Try again
              </Button>
              <Button onClick={() => window.location.reload()}>Reload page</Button>
              <Button variant="ghost" asChild>
                <a href="/dashboard"><Home className="h-4 w-4" /> Dashboard</a>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
}
