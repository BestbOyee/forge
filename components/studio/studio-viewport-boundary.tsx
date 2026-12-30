"use client";

import { Component, type ReactNode } from "react";

interface StudioViewportBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

interface StudioViewportBoundaryState {
  failed: boolean;
}

/**
 * Catches WebGL or scene-rendering failures so the Studio stays open with a
 * readable fallback instead of a blank viewport.
 */
export class StudioViewportBoundary extends Component<
  StudioViewportBoundaryProps,
  StudioViewportBoundaryState
> {
  state: StudioViewportBoundaryState = { failed: false };

  static getDerivedStateFromError(): StudioViewportBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    // The fallback explains the failure to the student.
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}
