import { HttpBackend, HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import { catchError, forkJoin, map, of, shareReplay } from "rxjs";
import { demoSessions } from "./demo-sessions";

/** Loads the fixtures the demo mode replays, once per app. */
@Injectable({ providedIn: "root" })
export class DemoData {
  // HttpBackend skips interceptors, so the demo API interceptor can use this without recursion.
  private readonly http = new HttpClient(inject(HttpBackend));

  /** LHM fixture readings: the real capture if present, else the synthetic one. Relative URLs work under a sub-path. */
  readonly baseReadings$ = this.http.get<LhmNode>("demo/lhm-sample.json").pipe(
    catchError(() => this.http.get<LhmNode>("demo/lhm-sample.synthetic.json")),
    map((tree) => flattenLhm(tree, 0)),
    shareReplay(1),
  );

  /** Sessions built from the PresentMon fixtures. The real capture is optional. */
  readonly sessions$ = forkJoin([
    this.text("presentmon-sample.csv"),
    this.text("presentmon-sample-v1.synthetic.csv"),
    this.text("presentmon-sample-v2.synthetic.csv"),
  ]).pipe(
    map(([real, v1, v2]) =>
      demoSessions(
        [
          { csv: v1, tag: "stock" },
          { csv: v2, tag: "undervolt -0.075V" },
          { csv: real, tag: "real capture" },
        ],
        Date.now(),
      ),
    ),
    shareReplay(1),
  );

  private text(name: string) {
    return this.http
      .get(`demo/${name}`, { responseType: "text" })
      .pipe(catchError(() => of(null)));
  }
}
