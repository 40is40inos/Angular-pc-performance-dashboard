import type { Routes } from "@angular/router";

// Every feature is a lazy chunk: its code downloads on first visit.
export const routes: Routes = [
  { path: "", pathMatch: "full", redirectTo: "live" },
  {
    path: "live",
    title: "Live · PC Dashboard",
    loadComponent: () => import("./features/live/live-page"),
  },
  {
    path: "history",
    title: "History · PC Dashboard",
    loadComponent: () => import("./features/history/history-page"),
  },
  {
    path: "sessions",
    title: "Sessions · PC Dashboard",
    loadComponent: () => import("./features/sessions/sessions-page"),
  },
  {
    path: "sessions/:id",
    title: "Session · PC Dashboard",
    loadComponent: () => import("./features/sessions/session-detail-page"),
  },
  {
    path: "compare",
    title: "Compare · PC Dashboard",
    loadComponent: () => import("./features/compare/compare-page"),
  },
  {
    path: "settings",
    title: "Settings · PC Dashboard",
    loadComponent: () => import("./features/settings/settings-page"),
  },
  { path: "**", redirectTo: "live" },
];
