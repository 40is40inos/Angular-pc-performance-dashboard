import { HttpBackend, HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import { catchError, map, shareReplay } from "rxjs";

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
}
