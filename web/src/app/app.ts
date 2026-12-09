import { BreakpointObserver, Breakpoints } from "@angular/cdk/layout";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatButtonModule } from "@angular/material/button";
import { MatListModule } from "@angular/material/list";
import { MatSidenavModule } from "@angular/material/sidenav";
import { MatToolbarModule } from "@angular/material/toolbar";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { map } from "rxjs";
import { DEMO_MODE } from "./core/demo/demo-mode";
import { ConnectionStatus } from "./shared/ui/connection-status";

@Component({
  selector: "app-root",
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatSidenavModule,
    MatListModule,
    MatButtonModule,
    ConnectionStatus,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./app.html",
  styleUrl: "./app.scss",
})
export class App {
  protected readonly demo = inject(DEMO_MODE);
  protected readonly nav = [
    { path: "/live", label: "Live" },
    { path: "/history", label: "History" },
    { path: "/sessions", label: "Sessions" },
    { path: "/compare", label: "Compare" },
    { path: "/settings", label: "Settings" },
  ];

  private readonly handset = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.Handset)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  protected readonly sidenavMode = computed(() =>
    this.handset() ? "over" : "side",
  );
}
