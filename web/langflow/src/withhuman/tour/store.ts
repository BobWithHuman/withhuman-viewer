// The first session's tour: wanted once the onboarding finishes (kept in localStorage, so it
// survives the reload the app may do while the try session comes), shown when a session's canvas
// has its nodes, and remembered as done once finished or skipped. The engine menu's 둘러보기
// starts it again. `#...tour` in the URL (opened on its own) asks for it too, for screenshots.

import { create } from "zustand";

const KEY = "withhuman.tour";
/** `on` while a trial session is wanted on screen: from 체험 (or the onboarding, which runs one)
 *  until its tour ends. */
const TRIAL_KEY = "withhuman.trial";

const read = (key = KEY) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (v: string, key = KEY) => {
  try {
    window.localStorage.setItem(key, v);
  } catch {
    // No storage: the tour is simply asked again next time.
  }
};

type Tour = {
  /** Wanted: shown as soon as a session's canvas is ready. */
  waiting: boolean;
  /** On screen, at mark `step`. */
  active: boolean;
  step: number;
  begin: () => void;
  go: (step: number) => void;
  /** Finished or skipped: not shown again on its own. */
  end: () => void;
};

export const useTour = create<Tour>((set) => ({
  waiting: read() === "want" || /[?&]tour\b/.test(window.location.hash),
  active: false,
  step: 0,
  begin: () => set({ waiting: false, active: true, step: 0 }),
  go: (step) => set({ step }),
  end: () => {
    write("done");
    write("off", TRIAL_KEY);
    set({ waiting: false, active: false, step: 0 });
  },
}));

/** Finished or skipped once: not offered again on its own. */
export const tourDone = () => read() === "done";

/** Skipped before it began (the 체험 mark on an empty record): as done. */
export function skipTour() {
  write("done");
  write("off", TRIAL_KEY);
  useTour.setState({ waiting: false, active: false, step: 0 });
}

/** The onboarding finished: the tour comes with the first session. */
export function wantTour() {
  // The onboarding ran a trial session: it shows until the tour ends.
  write("on", TRIAL_KEY);
  if (read() === "done") return;
  write("want");
  useTour.setState({ waiting: true, active: false, step: 0 });
}

/** The engine menu's 둘러보기, or 체험 with no session yet: again, as soon as a session's canvas
 *  is ready (kept, like the onboarding's, through a reload while the try session comes). */
export function startTour() {
  write("want");
  useTour.setState({ waiting: true, active: false, step: 0 });
}

/** Whether a trial session is wanted on screen (else it is left out of the record's lists). */
export const trialOpen = () => read(TRIAL_KEY) === "on";

/** 체험: a trial session, shown with its tour until the tour ends. Send `try` after. */
export function openTrial() {
  write("on", TRIAL_KEY);
  startTour();
}
