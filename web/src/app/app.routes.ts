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
  { path: "**", redirectTo: "live" },
];
